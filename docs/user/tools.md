# MCP servers and skills

T3 Code can add MCP servers to the agent sessions on an environment and hide skills from its
agents. Add, edit and remove servers in **Settings → Tools**, or ask an agent to add one: it asks you
for any key in a private card. Either way, a value marked **Secret** goes to T3 Code's secret store,
never into settings.json. You can also edit the environment's `<t3-home>/userdata/settings.json`
(`~/.t3/userdata/settings.json` by default) yourself. T3 Code reads the file as soon as it's saved.
Agent sessions get the change when they next start.

The mobile app lists each server once for all your environments. Tap one to sign in, change it, or add
it to more environments. A server's saved secrets stay on the environment that has them, so adding it
to another one asks for them again.

**Found in your agents** lists the servers Claude, Codex, Grok Build, Kiro,
GitHub Copilot, Antigravity and fx load from their own config files on that environment. **Add** copies one
into T3 Code's list, so every agent gets it. `${NAME}` references come along; keys and other values
written into the agent's config don't, so the form asks for them again. T3 Code never changes those
files. A server that signs in with OAuth needs signing in again in T3 Code.

Pasting a server's JSON snippet from its docs (`{"mcpServers": {...}}`) into the name field of
**Add server** fills in the whole form. **Show tools** in a server's menu starts it the way an agent
would and lists its tools with their parameters; **Built into T3 Code** does the same for T3 Code's
own server.

If the file isn't valid JSON or holds a value T3 Code can't read, T3 Code runs on default settings
until the file is fixed. The server log says what it couldn't read.

## MCP servers

Servers go under `mcpServers`, keyed by name. A name starts with a lowercase letter and uses only
lowercase letters, digits, `-` and `_`, up to 48 characters. Otherwise the JSON from a server's docs
works as written. Never put a key or token in this file. Name an environment variable instead, as
`${NAME}`, `${NAME:-default}` or `${env:NAME}`:

```json
{
  "mcpServers": {
    "playwright": { "command": "npx", "args": ["@playwright/mcp@latest"] },
    "github": {
      "url": "https://api.githubcopilot.com/mcp/",
      "headers": { "Authorization": "Bearer ${GITHUB_TOKEN}" }
    }
  }
}
```

T3 Code fills in variables when an agent session starts, from the environment T3 Code runs in. On
macOS and Linux it also reads them from your login shell, so an `export` in your shell profile works
for the desktop app too. A server that names a variable that isn't set is left out of the session,
and the server log says which variable.

A key an agent saved shows in the file as an empty value with `"valueRedacted": true`. Leave that
line as it is to keep the key. Keys are stored under the server's name, so after renaming a server,
ask an agent to set its keys again. T3 Code reads a value you write as written: a key typed into the
file reaches the server as written. Header values and OAuth client secrets show hidden in the app,
and the next settings save moves them to the secret store.

Most servers that sign in with OAuth need nothing more: the first agent session that uses one shows
a notice with a **Sign in** button. Some, such as Google's, only accept a client you registered with
them yourself. In Settings → Tools, edit the server and fill in **OAuth client**, or give that
client's ID and secret under `oauth` in the file, the secret as a `${NAME}` variable or saved by an
agent like any other key:

```json
{
  "mcpServers": {
    "gmail": {
      "url": "https://gmailmcp.googleapis.com/mcp/v1",
      "oauth": {
        "clientId": "1234-abc.apps.googleusercontent.com",
        "clientSecret": "${GMAIL_CLIENT_SECRET}"
      }
    }
  }
}
```

T3 Code signs in to such servers itself through its MCP gateway, and every agent that gets your
servers reaches them through T3 Code, which keeps the sign-in out of the agent's config. If an agent
was already signed in to a server you added here, sign in once more in T3 Code. To leave sign-in to
an agent, keep the server in that agent's own config instead.

The gateway also starts your T3 Code command servers on demand, for every agent that gets them. The
first session starts the server and saves the tool list the agent receives. Later sessions in the same project,
including other worktrees, see those tools immediately and start the server on first use.
Changing the server or its environment can require a new list. Servers that return a list
in multiple pages start with every session because the next page can depend on that process.

After 15 minutes, or longer if the server requests it, the next session that uses the server
refreshes the list in the background. If the tool list is empty, more than four hours old,
or the server reported a change and never sent a new list, the next session starts the server
to get a new list. Each session has its own process, so the server can ask for consent again
when it starts. If a connected server exits, the next call starts a new process. If startup
fails, open the command palette and select **Restart agent session**, or start a new thread.

A server stops soon after the agent that used it disconnects, or after about ten minutes if T3 Code
can't tell, and starts again on the next call. Changing or switching off a server stops it in open sessions too;
restart the agent session to use a changed one.
An OpenCode 2 server set by URL starts command servers itself, with every session, and Codex starts
them itself when an administrator manages its settings.

Servers an agent loads from its own config start as that agent starts them; add one to T3 Code to
start it on demand. Claude also handles startup for T3 Code's servers if an administrator manages MCP servers,
your settings allow or deny specific servers, your project sets `env` in Claude settings, or launch
flags change which servers or settings Claude loads.

If a server must start right away, such as to watch files or open a port, edit it in Settings → Tools
and turn on **Start with every session**. A server only one project uses has its
own choice; select the project first.

Set `"enabled": false` on a server to switch it off without removing it. The names `t3-code` and
`t3-code-direct` are taken by T3 Code's own servers.

These servers come on top of the ones each agent loads from its own config, which T3 Code never
edits. Claude, Codex, Grok Build, OpenCode, GitHub Copilot and the ACP agents (such as Kiro and Antigravity) get
them. An ACP agent that doesn't support URL servers gets only the command ones, plus the servers
T3 Code signed in to through the MCP gateway. OpenCode 1.x gets
them only when T3 Code starts the OpenCode server, not on one set by URL. Muse Code and Pi aren't
supported yet.

## Skills

**Settings → Skills** lists every skill the environment's agents find, grouped by where it lives: the
selected project, your personal folders (such as `~/.agents/skills` and `~/.claude/skills`), and
plugins. A skill is listed once even when several folders or agents have it.

Turning a skill off removes it from the composer's skill menu and hides it from Claude, Codex,
OpenCode and GitHub Copilot sessions. Other agents have no way to hide one skill, so they may still use it on their
own. A skill switched off in the agent's own settings shows as
off and can't be turned on here.

With a project selected, a switch overrides the environment for that project only: you can turn a
skill off for one project, or back on where the environment has it off. In a project that defines
its own MCP servers, these switches need permission to manage providers too, because saving one
saves the project's servers with it.

A **Conflict** mark means two different skills share a name. The switch turns both of them on or
off, so remove or rename the copy you don't want; the warning button beside the search lists every
conflict. Opening a skill shows the files in its folder; a skill marked **Includes
scripts** has files an agent could run.

### Adding skills

**Add skills** installs skills from a GitHub `owner/repo`, a git URL, or a folder on the
environment, the same way `npx skills add` does. T3 Code lists the skills in the source first, so
you can pick some and check which include scripts. Install only sources you trust.

With a project selected, skills go into the project's `.agents/skills` folder and its
`skills-lock.json`, which you can commit for your team. Otherwise they go into `~/.agents/skills`
for every project. Agents that only read their own folder, such as Claude, get a link to the skill.

With **All environments** selected, the list shows the skills on every connected environment. Each
row shows the machines that have the skill, or one mark when they all do, and a skill's page can
**Copy to** the environments missing it. A copy reinstalls from the skill's source when it has one
the other machine can reach, so it can be updated there too, and otherwise copies the files.

Skills installed this way, here or with `npx skills` in a terminal, are grouped by where they came
from, with one switch for the group. Their page has **Update**, which installs the latest version
from the same source, and **Remove**. Other skills in your own skill folders, such as
`~/.claude/skills` or a project's `.agents/skills`, can be removed from a skill's page too; skills
from plugins and the ones agents ship with can only be switched off. Installing runs the open-source
[`skills`](https://github.com/vercel-labs/skills) installer built into T3 Code, with its telemetry
off. Installing, updating and removing skills needs permission to manage providers.

In the file, `"disabledSkills": ["grill-me"]` hides those skills from agents on the environment. Use each skill's
exact name. Agents can switch and install skills too, with T3 Code's `t3_skills_*` tools.

## Per project

Ask an agent to add a server for one project only, or to switch one off there. Select the project
in **Settings → Tools** to see the servers it adds, edit or remove one, or sign in to or out of it.
**Servers in this project** below the lists also switches the environment's servers off or on there
and adds servers only that project's agents get. In the file, `projectSettingsOverrides`, keyed by
project id, changes these for one project:

```json
{
  "projectSettingsOverrides": {
    "<project id>": {
      "mcpServers": {
        "linear": { "enabled": false },
        "tracker": { "command": "tracker-mcp" }
      },
      "disabledSkills": { "grill-me": false, "prepare-pr": true }
    }
  }
}
```

A server with a command or URL is added to the project, replacing an environment server of the same
name. One with only `"enabled"` switches an environment server off or on for the project. Under
`disabledSkills`, `true` hides a skill in the project and `false` brings back one the environment
hides.

## Per thread

The composer's **Tools** chip lists the servers and skills a thread gets and switches each one on or
off for that thread only, even where settings have it off. A new thread starts with the switches
picked in its draft, and threads it launches or delegates to start with a copy. **Follow settings**
drops the thread's own switches. In a thread that has already started, a change reaches the agent
with your next message, when T3 Code restarts its session; switches can't change while the agent is
working.
