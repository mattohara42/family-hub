# Pond Chimes — backlog / next up

Ideas to pick up in a future session. (A new session starts fresh, so this
file is the memory.)

## ⚠️ Branch cleanup pending (from the 2026-08-31 audit)

Four stale branches to delete — **no unmerged work here**, no open PRs. All
four are squash-merged leftovers whose content is already in `main` (squash
rewrites the SHA, so git still reports them as "ahead").

```
git push origin --delete claude/new-session-ww9ro2                 # was ed62bea
git push origin --delete claude/ripple-frog-audio-n6h769           # was 0b7dac4
git push origin --delete claude/session-overview-next-steps-kxgpm2 # was cf1e038
git push origin --delete claude/whats-next-k32r3o                  # was 88bfe43
```

`claude/new-session-ww9ro2` is the one that looked alarming at first glance —
"M2: frogs and dragonflies join the ensemble", 39 commits behind. It's a false
alarm: the frogs and dragonflies are already in `main` (`index.html`,
`README.md` and `docs/CONCEPTS.md` all reference them). The branch is the
pre-squash original.

Any deletion is reversible: `git push origin <sha>:refs/heads/<branch>`.
Enabling **Settings → General → "Automatically delete head branches"** stops
these accumulating.

## Lite mode: check it on the Pi (added 2026-12-16, updated 2026-12-18)

On 2026-12-18 Matt reported the half-resolution lite pond was much slower and
jerkier on the panel than before. Lite now draws at full resolution and keeps
only the lighter audio. If the panel is still worse than the Dec 9 pond, try
the pond on its own at `pond/index.html?lite=0`: if that is smooth, the audio
side of lite is the problem too and lite should go entirely.

Lite mode should switch on by itself on the Pi 3B+ panel (1GB ARM). The hub
vendors `pond/` as a subtree, so it only reaches the panel after
`git subtree pull --prefix=pond https://github.com/mattohara42/pond-chimes main --squash`
in family-hub. Then check two things on the panel: does the pond feel smoother,
and can you hear taps and idle notes? If it's still silent, the hub's
SCREENSAVER_BACKLOG.md lists the next suspects (bigger PipeWire quantum).
If lite doesn't turn on by itself, the detection guess is wrong: use `?lite=1`.

## Notes

- **Matt's birthday message already exists.** On June 8 the narwhal breaches and
  a "Happy birthday, Matt!" card fades in (same as every birthday — see the
  birthday manager in `updateDiscoveries` and the `BIRTHDAYS` table). If a
  bigger / longer / more prominent message is wanted for Matt specifically,
  enhance the card for that entry.

## Handy pointers

- Birthdays are the `BIRTHDAYS` array near the discoveries in `index.html`
  (name, month, day, animal id).
- Hidden test/re-show: press-and-hold on the stony left shore to summon and
  cycle every discovery (including the birthday animals) regardless of date.

## Other deferred (from the README status)

- Feeding mechanic; settings UI; optional weather/season sound; more discoveries.
