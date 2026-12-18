# Threads for Buzz

A [Buzz](https://github.com/block/buzz-app) desktop plugin for naming threads
and keeping track of them.

- **Threads page** with a sidebar badge: every named thread across your
  channels, newest activity first. Rename in place, filter by channel, see
  unread replies and mark them read, see which threads have an agent working
  (and for how long), and pin threads or mark them done. Pinned threads stay
  on top as one-line rows; past ten, the quietest fold behind a "more pinned"
  row, and a pin with unread replies or a working agent always shows. A done
  thread comes back when something new happens in it. A reply arrow marks a
  thread where it's your turn: an agent replied and no one has answered since
  (hidden while the agent is still working, and once the thread is done);
  the "Your turn" toggle narrows the list to just those. An agent that
  leaves work running after its turn (a build, CI, a timer) marks the thread
  with `threads_background`; still dots stand in for the arrow until the
  agent clears the mark when that work finishes, or the mark expires
  (replies and later turns leave it in place); the sidebar badge shows the
  same still dots while any such work is pending, so you can tell before
  restarting Buzz. A "Draft" tag marks threads where you've started a reply on this device and
  not sent it.
- **In the channel:** a thread's name shows under its first message, on the
  same side as its replies, and opens the thread. A pin or check beside it
  shows it's pinned or done (a done thread's name is dimmed, and so is its
  opening message until you hover the message); click it to undo, or hover
  the name to pin it or mark it done. Name a thread with **Name thread…** in a message's menu,
  or from the Threads page.
- **Inside a named thread:** **Pin** and **Mark done** sit above its reply box
  and show whether the thread is already pinned or done, so you can file it
  without going back to the Threads page.
- **Agents** get a `threads_title` tool and a short standing instruction to
  name threads they're asked into or start themselves. If an agent running on
  this device finishes answering a new thread without naming it, the plugin
  wakes it once in that thread to name it.

![The Threads page: one-line pinned threads with the rest folded behind "more pinned", then named threads across channels with unread counts and an agent working in one](docs/threads-page.png)

![Named threads in a channel: names on the side of their replies, pinned and done ones marked, and the pin and done toggles beside a hovered name](docs/channel-titles.png)

![A channel with named threads, and a thread tab showing its name](docs/channel-and-tab.png)

![Inside a pinned thread: Mark done and Pinned above the reply box](docs/thread-marks.png)

Names are shared with everyone in the channel, agents included. Pins and done
marks are private: they live in one record in a private channel only you are
in, so they follow you across your devices.

## Thread tabs

Showing a thread's name on its tab, and renaming a thread from its tab, needs a
Buzz host change that isn't in stock Buzz yet: a plugin hook for thread tab
labels, proposed upstream from
[`feat/plugin-thread-tab-labels`](https://github.com/jhedlund/buzz-app/tree/feat/plugin-thread-tab-labels).
The plugin checks for it. Without it, tabs show the thread's first line and
everything else works as described above.

![Rename thread from its tab, saying who will see the name](docs/rename-thread.png)

## Install

In Buzz, open **Settings → Plugins → Manage plugins → Add**, choose a Git
repository and enter `https://github.com/jhedlund/buzz-threads-plugin` with
reference `release`. That branch holds the built plugin, published by CI on
every change to `main`. Buzz checks it hourly and shows **Update** when there's
a new build.

To run a local build instead, `npm install && npm run build`, then **Add →
Browse** and pick the `dist` folder.

## Develop

```sh
npm test         # node --test on the title, marks, cache and agent-tool modules
npm run typecheck
npm run build    # dist/: one self-contained plugin.js, manifest.json and icon.png
```

After the first install, rebuild and reload the plugin from Settings (or
with an agent's `plugin_reload`).

`src/host.ts` declares the part of the Buzz plugin API this plugin uses.
Upstream's type package (`@buzz/author`) is generated inside a buzz-app
checkout and isn't published, so these types follow its `src/plugins/author.ts`
by hand. Several of the APIs used here are ones upstream marks as likely to
change; if an update breaks the plugin it shows as failing to start in
**Settings → Plugins**.
