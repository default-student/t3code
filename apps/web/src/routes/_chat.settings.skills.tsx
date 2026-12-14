// fork: skills
import { createFileRoute } from "@tanstack/react-router";

import { SkillsSettings } from "../components/settings/SkillsSettings";
import { validateSkillsSearch } from "../components/settings/skillsSettings.logic.fork";

function SettingsSkillsRoute() {
  const { skill } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <SkillsSettings
      {...(skill === undefined ? {} : { skill })}
      // A skill's page replaces the entry: Escape from the list then still leaves Settings.
      onOpenSkill={(name) =>
        void navigate({
          search: name === null ? {} : { skill: name },
          replace: true,
          resetScroll: false,
        })
      }
    />
  );
}

export const Route = createFileRoute("/_chat/settings/skills")({
  validateSearch: validateSkillsSearch,
  component: SettingsSkillsRoute,
});
