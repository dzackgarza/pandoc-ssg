export type FileClass = "reserved" | "page" | "asset" | "opaque";

export interface ClassifiedFile {
  relPath: string;
  class: FileClass;
}

export interface SiteConfig {
  passthrough: { path: string }[];
  dirTypes: { dir: string; type: string }[];
  pageTypes: Record<string, PageType>;
  schemas: Record<string, SchemaDefinition>;
  componentHandlers: Record<string, ComponentHandler>;
  islands: Record<string, IslandEntry>;
  generatedArtifacts: GeneratedArtifactRule[];
  filters?: RegistryFile[];
}

export type RegistrySource = "pandoc" | "content";

export interface RegistryFile {
  path: string;
  source?: RegistrySource;
}

export interface PageScaffold {
  alias?: string;
  dir: string;
  filename: string;
  fields?: Record<string, string>;
}

export interface PageType {
  name: string;
  schema: string;
  template: string;
  defaults: string;
  filters?: RegistryFile[];
  scaffold?: PageScaffold;
  feed?: "blog";
  source?: RegistrySource;
}

export type SchemaFieldType = "string" | "date" | "string[]";

export interface SchemaField {
  name: string;
  type: SchemaFieldType;
  required: boolean;
}

export interface SchemaDefinition {
  fields: SchemaField[];
}

export interface ComponentHandler {
  handler: string;
  module?: RegistryFile;
  island?: string;
}

export interface IslandEntry {
  entry: string;
  output: string;
  source?: RegistrySource;
  dataOutput?: string;
  dataSource?: string;
  mount?: string;
}

export interface GeneratedArtifactRule {
  kind: GeneratedEntry["kind"];
  source?: string;
  output: string;
}

export interface PageMeta {
  title: string;
  site: {
    page: true;
    schema?: string;
    type?: string;
    route?: string;
  };
  date?: string;
  tags?: string[];
  categories?: string[];
}

export interface RouteEntry {
  source: string;
  url: string;
  output: string;
  type: string;
  schema: string;
  dependencies?: ManifestDependency[];
}

export interface PassthroughEntry {
  source: string;
  output: string;
  dependencies?: ManifestDependency[];
}

export interface GeneratedEntry {
  output: string;
  kind: "data" | "island" | "theme";
  dependencies?: ManifestDependency[];
}

export type ManifestDependencyOrigin = "content" | "pandoc" | "config" | "absolute";

export type ManifestDependencyKind =
  | "defaults"
  | "filter"
  | "island-entry"
  | "content-data"
  | "items-data"
  | "macro-manifest"
  | "navigation"
  | "passthrough-source"
  | "site-config"
  | "source-page"
  | "template"
  | "theme-asset";

export interface ManifestDependency {
  kind: ManifestDependencyKind;
  path: string;
  origin: ManifestDependencyOrigin;
  key?: string;
}

export interface Manifest {
  schemaVersion: 2;
  routes: RouteEntry[];
  passthrough: PassthroughEntry[];
  generated: GeneratedEntry[];
}

export interface NavItem {
  title: string;
  href?: string;
  weight: number;
  children?: NavItem[];
}

export interface BuildOptions {
  contentDir: string;
  pandocDir: string;
  outDir: string;
}
