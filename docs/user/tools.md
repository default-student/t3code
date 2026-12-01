# MCP servers and skills

T3 Code can add MCP servers to the agent sessions on an environment and hide skills from its
agents. **Settings → Tools** manages both. Pick a project in the settings crumb to change them for
that project only. Agent sessions get a change when they next start; use **Restart agent session**
in the command palette to pick it up in an open thread.

You can also ask an agent to add a server: it asks you for any key in a private card, and T3 Code
keeps the key in its secret store, never in settings.json. Or edit the environment's
`<t3-home>/userdata/settings.json` (`~/.t3/userdata/settings.json` by default) yourself. T3 Code
reads the file as soon as it's saved.

If the file isn't valid JSON or holds a value T3 Code can't read, T3 Code runs on default settings
until the file is fixed. The server log says what it couldn't read.

## MCP servers

The **MCP servers** tab lists servers T3 Code adds to every agent session, next to its own
`t3-code` server and the servers each agent already loads from its own config, which keep working
unchanged. T3 Code never edits those config files.

**Add server** takes a command (such as `npx -y @playwright/mcp`) or a URL. Pasting the JSON
snippet from a server's documentation fills in the form. Environment variables and headers are
marked secret by default: secret values are stored on the environment and never shown again, so
leave the field empty to keep one or type a new value to replace it. Adding or editing a server
needs permission to manage providers, because a server runs on the environment for every agent.

With a project selected, servers you add belong to that project. Giving one the same name as an
environment server replaces it for the project, which is how to point a project at a different
account. Inherited servers can be switched off for the project without removing them elsewhere.

Open a server, including `t3-code`, to see its tools and the parameters each takes. T3 Code starts
the server the way an agent would to ask for them, so this works for a server that's switched off
too, and needs permission to manage providers. A URL server that wants you to sign in can't be
listed this way; add an access token as a header instead.

In the file, servers go under `mcpServers`, keyed by name. A name starts with a lowercase letter and uses only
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
ask an agent to set its keys again. T3 Code never changes a value you write: a key typed into the
file stays there in plain text and reaches the server as written.

Set `"enabled": false` on a server to switch it off without removing it. The names `t3-code` and
`t3-code-direct` are taken by T3 Code's own servers.

These servers come on top of the ones each agent loads from its own config, which T3 Code never
edits. Claude, Codex, Grok Build, OpenCode and the ACP agents (such as Kiro and Antigravity) get
them; an ACP agent that doesn't support URL servers gets only the command ones. OpenCode 1.x gets
them only when T3 Code starts the OpenCode server, not on one set by URL. Muse Code and Pi aren't
supported yet.

## Skills

The **Skills** tab lists every skill the environment's agents find, grouped by where it lives: the
selected project, your personal folders (such as `~/.agents/skills` and `~/.claude/skills`), and
plugins. A skill is listed once even when several folders or agents have it.

Turning a skill off removes it from the composer's skill menu and hides it from Claude, Codex and
OpenCode sessions. Other agents have no way to hide one skill, so they may still use it on their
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

Ask an agent to add a server for one project only, or to switch one off there. In the file,
`projectSettingsOverrides`, keyed by project id, changes these for one project:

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
