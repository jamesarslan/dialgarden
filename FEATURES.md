# Dialgarden DG–16

A browser groovebox with eight synthesized voices. A single project contains four one-bar patterns, the mixer and a song order. The synth, effects and WAV renderer all run in your browser. The optional [Rust server](README.md#self-host-with-docker) stores the editable projects.

## Make your first loop

1. Press **Play** to hear Citrus Circuit. Click its name at the top to open Projects. Choose **Duplicate** to keep an untouched copy, or **New project** to start with an empty pattern.
2. In **Sequencer**, tap a pad to add or remove a note. Drag from an empty pad to draw notes. Drag from a filled pad to erase. A phone shows eight steps at a time. Use the two numbered tabs for the other half of the bar.
3. Choose the **pencil** and tap a pad to edit its velocity. Bass, Keys and Lead also have a pitch menu. Right-click or Shift-click any pad for the same editor.
4. Tap **BPM** in time with a beat or type a tempo from 55 to 190. Drag Swing upward for a later offbeat. Click the key readout to choose one of twelve roots and a major or natural minor scale.
5. Press **Record** to start overdubbing. Hit a voice or use the keyboard to write notes on the current sixteenth. Recording a new pitch replaces that voice’s existing note at that step. Press Record again to keep listening without writing.
6. Copy A to B, change a few hits and open **Song**. Append patterns with the plus buttons. Select a bar to replace it, move it left or right, or remove it. Playback loops the order of up to 32 bars. Returning to Sequencer or Mixer loops one pattern.
7. Choose **Export WAV**, then a pattern with 1, 2, 4, 8 or 16 repeats, or the full song. Use **Download editable project** to keep a JSON copy for later editing.

The dice generate a new rhythm on the current pattern. The eraser clears it. Undo and redo retain up to 64 edit groups in the current session. Switching projects clears the history.

## Perform and mix

| Control | Action |
| --- | --- |
| Space or Escape | Toggle playback or stop and rewind |
| R | Toggle overdub |
| A S D F G H J K | Trigger kick, snare, clap, hi-hat, percussion, bass, keys and lead |
| Z X C V B N M , | Play an octave of the selected bass, keys or lead scale |
| 1 2 3 4 | Choose pattern A, B, C or D |
| Ctrl or Command + Z | Undo |
| Ctrl or Command + Y, or Shift + Ctrl or Command + Z | Redo |
| ? | Show the in-app guide |

Tap a voice to hear it and reveal its controls. Bass, Keys and Lead include a playable eight-note keyboard. Drag a knob vertically, hold Shift for fine adjustment or use the arrow keys. Double-click to reset. Each voice has level, pan, tuning, decay, tone, tempo-synced delay and reverb controls. The master filter shapes the whole mix. Mixer shows all eight faders with **M** for mute and **S** for solo. Several voices can be soloed together.

## Save, restore and share

Open the project picker to rename, duplicate or delete a project, import JSON, download a library backup or add fresh demo songs. The original examples are Citrus Circuit at 118 BPM, Velvet Transit at 86 BPM and Pocket Disco at 126 BPM. Import adds copies with new IDs and leaves existing projects intact. JSON import accepts one project or a library of up to 128 songs under 4 MB.

The static demo saves in browser storage, which may be cleared when you clear site data. A self-hosted copy uses a single shared SQLite workspace. Use one editing tab at a time. If the server reports a conflict, download your changes before reloading. The recovery file can be imported from Projects.

## Audio and testing

Web Audio oscillators, seeded noise, filters and envelopes generate the sounds. Playback uses a short lookahead scheduler and a live waveform. Keep the tab active while playing. Background tabs can throttle audio scheduling. Recording captures sequencer events only. There is no microphone, sample upload, third-party music catalog or external audio service.

Export renders the same synth graph in an `OfflineAudioContext`. A one-bar preroll lets effect tails carry into the start of the loop. The crop is rounded to the nearest sample at 44.1 kHz. The output is 16-bit stereo PCM. Mutes, solos, filter and master level affect the file.

Run the model and encoding tests with `npm test`. For browser tests, use a Playwright Chromium installation or set `BROWSER_CHANNEL` to `chrome` for a local Chrome installation.

```sh
npx playwright install chromium
npm run test:ui
```

The browser suite builds a production preview, exercises the sequencer, mixer, song controls, storage, touch input and live recording, then checks the downloaded WAV’s length and signal levels. Dependency and font licenses are collected in [third-party notices](public/THIRD-PARTY-NOTICES.txt).
