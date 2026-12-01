# Threads for Buzz

A [Buzz](https://github.com/block/buzz-app) desktop plugin for naming threads
and keeping track of them.

- **Threads page** with a sidebar badge: every named thread across your
  channels, newest activity first. Rename in place, filter by channel, see
  unread replies and mark them read, see which threads have an agent working
  (and for how long), and pin threads or mark them done. A done thread comes
  back when something new happens in it.
- **In the channel:** a thread's name shows under its first message and opens
  the thread. Rename a thread from its tab (on Buzz builds with thread-tab names) or from the Threads page.
- **Agents** get a `threads_title` tool and a short standing instruction to
  name threads they're asked into or start themselves.

Names are shared with everyone in the channel. They use the same records as
the `buzz` CLI and Buzz 0.x (`buzz.thread-title` artifacts), so names set
there show here and the other way round. Pins and done marks are private:
they live in one record in a private system channel only you are in, so they
follow you across your devices.

## Install

Build it, then in Buzz open **Settings → Plugins → Manage plugins → Add**,
choose **Browse** and pick the `dist` folder.

```sh
npm install
npm run build
```

If your Buzz build bundles the older "Named threads" plugin, turn that one
off; running both shows every name twice.

## Develop

```sh
npm test         # node --test on the title, marks and agent-tool modules
npm run typecheck
npm run build    # one self-contained dist/plugin.js plus manifest.json
```

After the first install, rebuild and reload the plugin from Settings (or
with an agent's `plugin_reload`).

`src/host.ts` declares the part of the Buzz plugin API this plugin uses.
Upstream's type package (`@buzz/author`) is generated inside a buzz-app
checkout and isn't published, so these types follow its `src/plugins/author.ts`
by hand. Several of the APIs used here are ones upstream marks as likely to
change; if an update breaks the plugin it shows as failing to start in
**Settings → Plugins**.
