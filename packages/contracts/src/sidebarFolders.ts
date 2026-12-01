// Fork: user folders above the project folders of the boring sidebar, saved in server settings.
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

export const SIDEBAR_USER_FOLDER_NAME_MAX_LENGTH = 80;

export const SidebarUserFolder = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  parentId: Schema.NullOr(Schema.String).pipe(Schema.withDecodingDefault(Effect.succeed(null))),
  /** Position among siblings; ties sort by name. */
  order: Schema.Number.pipe(Schema.withDecodingDefault(Effect.succeed(0))),
});
export type SidebarUserFolder = typeof SidebarUserFolder.Type;

/** Projects are filed by physical project key (`environmentId:workspaceRoot`). */
export const SidebarUserFolderProject = Schema.Struct({
  projectKey: Schema.String,
  folderId: Schema.String,
});
export type SidebarUserFolderProject = typeof SidebarUserFolderProject.Type;

// Bad entries drop alone, so a hand edit of settings.json cannot reset the tree or the settings.
const entriesDroppingInvalid = <Entry extends Schema.Top>(entry: Entry) => {
  const decodeEntry = Schema.decodeUnknownOption(entry as never);
  return Schema.Array(Schema.Unknown).pipe(
    Schema.decodeTo(
      Schema.Array(entry),
      SchemaTransformation.transform<ReadonlyArray<Entry["Encoded"]>, ReadonlyArray<unknown>>({
        decode: (values) =>
          values.filter((value) => Option.isSome(decodeEntry(value))) as Entry["Encoded"][],
        encode: (values) => values,
      }),
    ),
    Schema.withDecodingDefault(Effect.succeed([])),
  );
};

/**
 * Arrays, not records: settings patches deep-merge objects, so a record would keep links the
 * client removed. A patch always carries the whole value.
 */
export const SidebarUserFolders = Schema.Struct({
  folders: entriesDroppingInvalid(SidebarUserFolder),
  projects: entriesDroppingInvalid(SidebarUserFolderProject),
});
export type SidebarUserFolders = typeof SidebarUserFolders.Type;

export const DEFAULT_SIDEBAR_USER_FOLDERS: SidebarUserFolders = { folders: [], projects: [] };
