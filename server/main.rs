use axum::{
    Router,
    body::Body,
    extract::{DefaultBodyLimit, Request, State},
    http::{HeaderMap, StatusCode as Code, header},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::get,
};
use base64::{Engine, engine::general_purpose::STANDARD};
use rusqlite::{Connection, params};
use sha2::{Digest, Sha256};
use std::{
    env,
    sync::{Arc, Mutex},
};
use subtle::ConstantTimeEq;
use tower_http::services::ServeDir;

const APP: &str = env!("CARGO_PKG_NAME");
const LIMIT: usize = 12 * 1024 * 1024;

#[derive(Clone)]
struct App {
    db: Arc<Mutex<Connection>>,
    page: Arc<String>,
    host: Option<String>,
    auth: Option<[u8; 32]>,
}

fn init(db: Connection) -> rusqlite::Result<Arc<Mutex<Connection>>> {
    db.execute_batch(
        "PRAGMA journal_mode=WAL;
         CREATE TABLE IF NOT EXISTS workspace (
           id INTEGER PRIMARY KEY CHECK(id=1),
           revision INTEGER NOT NULL,
           payload TEXT NOT NULL CHECK(json_valid(payload)),
           modified INTEGER NOT NULL DEFAULT (unixepoch())
         );
         INSERT OR IGNORE INTO workspace(id, revision, payload) VALUES(1,0,'null');",
    )?;
    Ok(Arc::new(Mutex::new(db)))
}

async fn protect(State(app): State<App>, request: Request, next: Next) -> Response {
    let host = request
        .headers()
        .get(header::HOST)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<axum::http::uri::Authority>().ok());
    if !host.is_some_and(|v| {
        matches!(v.host(), "localhost" | "127.0.0.1" | "[::1]")
            || Some(v.host()) == app.host.as_deref()
    }) {
        return Code::FORBIDDEN.into_response();
    }
    if let Some(expected) = app.auth {
        let presented = request
            .headers()
            .get(header::AUTHORIZATION)
            .map(|v| v.as_bytes())
            .unwrap_or_default();
        if !bool::from(Sha256::digest(presented).as_slice().ct_eq(&expected)) {
            return (
                Code::UNAUTHORIZED,
                [(
                    header::WWW_AUTHENTICATE,
                    "Basic realm=\"Private workspace\", charset=\"UTF-8\"",
                )],
            )
                .into_response();
        }
    }
    if request.uri().path().starts_with("/api/")
        && !request
            .headers()
            .get("x-vault-app")
            .is_some_and(|v| v == APP)
    {
        return Code::FORBIDDEN.into_response();
    }
    let mut res = next.run(request).await;
    res.headers_mut()
        .insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
    res.headers_mut()
        .insert(header::X_CONTENT_TYPE_OPTIONS, "nosniff".parse().unwrap());
    res.headers_mut()
        .insert(header::X_FRAME_OPTIONS, "DENY".parse().unwrap());
    res.headers_mut()
        .insert(header::REFERRER_POLICY, "no-referrer".parse().unwrap());
    res
}

async fn index(State(app): State<App>) -> Html<String> {
    Html((*app.page).clone())
}

type ResultResponse = Result<Response, Code>;

async fn read(State(app): State<App>) -> ResultResponse {
    let (version, data): (i64, String) = tokio::task::spawn_blocking(move || {
        app.db.lock().unwrap().query_row(
            "SELECT revision, payload FROM workspace WHERE id=1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
    })
    .await
    .map_err(|_| Code::INTERNAL_SERVER_ERROR)?
    .map_err(|_| Code::INTERNAL_SERVER_ERROR)?;
    Ok((
        [
            ("content-type", "application/json".to_owned()),
            ("x-revision", version.to_string()),
        ],
        Body::from(data),
    )
        .into_response())
}

async fn write(State(app): State<App>, headers: HeaderMap, data: String) -> ResultResponse {
    let revision: i64 = headers
        .get("x-revision")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse().ok())
        .ok_or(Code::PRECONDITION_REQUIRED)?;
    tokio::task::spawn_blocking(move || {
        let value: serde_json::Value = serde_json::from_str(&data).map_err(|_| Code::BAD_REQUEST)?;
        if !value.is_object() && !value.is_array() { return Err(Code::BAD_REQUEST); }
        let rows = app.db.lock().unwrap().execute(
            "UPDATE workspace SET revision=revision+1, payload=?1, modified=unixepoch() WHERE id=1 AND revision=?2",
            params![data, revision],
        ).map_err(|_| Code::INTERNAL_SERVER_ERROR)?;
        if rows != 1 { return Err(Code::CONFLICT); }
        Ok((Code::NO_CONTENT, [("x-revision",(revision+1).to_string())]).into_response())
    }).await.map_err(|_| Code::INTERNAL_SERVER_ERROR)?
}

fn routes(app: App) -> Router {
    Router::new()
        .route("/", get(index))
        .route("/index.html", get(index))
        .route("/api/state", get(read).put(write))
        .fallback_service(ServeDir::new("dist").append_index_html_on_directories(false))
        .layer(DefaultBodyLimit::max(LIMIT))
        .layer(middleware::from_fn_with_state(app.clone(), protect))
        .with_state(app)
}

fn auth_hash(password: &str) -> [u8; 32] {
    Sha256::digest(format!(
        "Basic {}",
        STANDARD.encode(format!("owner:{password}"))
    ))
    .into()
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let address: std::net::SocketAddr = env::var("BIND")
        .unwrap_or_else(|_| "127.0.0.1:8313".into())
        .parse()?;
    let host = env::var("APP_HOST").ok().filter(|v| !v.is_empty());
    let auth = env::var("APP_PASSWORD")
        .ok()
        .filter(|v| !v.is_empty())
        .map(|p| auth_hash(&p));
    if host.is_some() && auth.is_none() {
        return Err("Set APP_PASSWORD when using APP_HOST".into());
    }
    if !address.ip().is_loopback()
        && auth.is_none()
        && env::var("LOOPBACK_PROXY").as_deref() != Ok("1")
    {
        return Err("Set APP_PASSWORD for non-loopback binds".into());
    }
    let html = std::fs::read_to_string("dist/index.html")
        .map_err(|_| "Run npm ci and npm run build first")?;
    let page = html.replacen(
        "</head>",
        &format!("<meta name=\"local-vault\" content=\"{APP}\"></head>"),
        1,
    );
    if page == html {
        return Err("Missing head tag in build".into());
    }
    std::fs::create_dir_all("data")?;
    let db = init(Connection::open(format!("data/{APP}.sqlite3"))?)?;
    let app = App {
        db,
        page: Arc::new(page),
        host,
        auth,
    };
    let listener = tokio::net::TcpListener::bind(address).await?;
    println!("{APP} listening on http://{address}");
    axum::serve(listener, routes(app))
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tower::ServiceExt;

    fn test_app() -> App {
        App {
            db: init(Connection::open_in_memory().unwrap()).unwrap(),
            page: Arc::new("test".into()),
            auth: None,
            host: None,
        }
    }

    async fn call(app: &App, host: &str, rev: &str, data: &str) -> Response {
        let mut builder = Request::builder()
            .uri("/api/state")
            .header("Host", host)
            .header("x-vault-app", APP);
        if !data.is_empty() {
            builder = builder.method("PUT").header("x-revision", rev);
        }
        routes(app.clone())
            .oneshot(builder.body(Body::from(data.to_owned())).unwrap())
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn compare_and_swap() {
        let app = test_app();
        assert_eq!(
            call(&app, "localhost", "", "").await.headers()["x-revision"],
            "0"
        );
        let body = r#"{"notes":"first"}"#;
        assert_eq!(
            call(&app, "localhost", "0", body).await.status(),
            Code::NO_CONTENT
        );
        assert_eq!(
            call(&app, "localhost", "0", "{}").await.status(),
            Code::CONFLICT
        );
        let res = call(&app, "localhost", "", "").await;
        assert_eq!(res.headers()["x-revision"], "1");
        assert_eq!(
            axum::body::to_bytes(res.into_body(), 1024).await.unwrap(),
            body
        );
    }

    #[tokio::test]
    async fn invalid_writes() {
        let app = test_app();
        assert_eq!(
            call(&app, "localhost", "0", "null").await.status(),
            Code::BAD_REQUEST
        );
        assert_eq!(
            call(&app, "localhost", "0", "{").await.status(),
            Code::BAD_REQUEST
        );
        assert_eq!(
            call(&app, "localhost", "", "{}").await.status(),
            Code::PRECONDITION_REQUIRED
        );
        assert_eq!(
            call(&app, "localhost", "0", &"a".repeat(LIMIT + 1))
                .await
                .status(),
            Code::PAYLOAD_TOO_LARGE
        );
    }

    #[tokio::test]
    async fn require_host_header_and_credentials() {
        let mut app = test_app();
        assert_eq!(
            call(&app, "other.test", "", "").await.status(),
            Code::FORBIDDEN
        );
        let req = Request::builder()
            .uri("/api/state")
            .header("host", "localhost")
            .body(Body::empty())
            .unwrap();
        assert_eq!(
            routes(app.clone()).oneshot(req).await.unwrap().status(),
            Code::FORBIDDEN
        );
        app.auth = Some(auth_hash("demo"));
        assert_eq!(
            call(&app, "localhost", "", "").await.status(),
            Code::UNAUTHORIZED
        );
        let req = Request::builder()
            .uri("/")
            .header("host", "localhost")
            .header(
                "authorization",
                format!("Basic {}", STANDARD.encode("owner:demo")),
            )
            .body(Body::empty())
            .unwrap();
        assert_eq!(routes(app).oneshot(req).await.unwrap().status(), Code::OK);
    }
}
