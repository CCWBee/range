# A hosted playtest that records how it ran

## Asked for

The owner, 24 December 2026: "eventually ask me to, host it sticking it live with telemetry recorded etc I'll play it". This takes the place of testing over home wifi. The local server stays as a tool for developers.

Not approved yet: the deploy itself. Ask when the build is ready, naming the address, what is recorded and where it is kept.

## When

After the scene, aircraft and engines have merged, the phone version is built, and there is enough game to play: flight, weapons, enemies, sound and screen controls. An earlier build may be offered if it answers a question that nothing else can.

## Working choices, open to change

- Its own address, separate from the live game, which keeps the old look until the owner says otherwise. Not linked from anywhere and marked so that search engines leave it out. The public repository is not pushed for this: the build is uploaded directly.
- Recorded: build number, quality level, drawing size, screen size, the browser's reported graphics name, load time, bytes, frame times summed up every few seconds (median, slowest twentieth, longest) with where the aircraft was and what was on screen, change over time as the phone heats up, errors, lost graphics contexts, and the page being reloaded by the browser. Play events: take-off, shots, hits, crash, landing, restart.
- Not recorded: name, address on the network, location, or an identifier that lasts beyond the visit.
- The page says that it records how the game runs. Records are kept 30 days. Sending is small, batched, never holds up a frame, and a failed send never affects play.
- The receiving end limits the size and rate of what it accepts, and only the owner can read the records.
- A script turns a session into one page: frame rate along the flight, the worst moments and what was on screen.

## Proof before asking

A full session played by a script at phone size, its records read back and matched to what the page measured; the cost of recording shown to be lost in the noise; bad and oversized records refused; and a way to take the whole thing down.
