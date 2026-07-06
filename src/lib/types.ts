export type FlagValue = unknown;

export type RawFlagEntry = Record<string, FlagValue>;

export type FlagClient = 'mobile' | 'extension';
export type FlagEnvironment = 'dev' | 'prod' | 'test';
export type FlagDistribution = 'main';

export type FlagContext = {
  client: FlagClient;
  distribution: FlagDistribution;
  environment: FlagEnvironment;
};

export type ContextKey = `${FlagClient}/${FlagEnvironment}`;

export type FlagGroup = 'boolean' | 'threshold' | 'config' | 'other';

export type FlagVariant = {
  context: FlagContext;
  contextKey: ContextKey;
  value: FlagValue | null;
  present: boolean;
  group: FlagGroup;
};

export type FlagMaintainer = {
  name: string;
  email: string;
};

export type FlagMetadata = {
  key: string;
  name: string;
  description: string;
  maintainer: FlagMaintainer;
  mostRecentUpdateAt: string | null;
  mostRecentEnvironment: string | null;
  daysSinceLastMaintained: number | null;
  isStale: boolean;
  projectKey: string;
};

export type FlagByName = {
  name: string;
  metadata: FlagMetadata | null;
  variants: FlagVariant[];
  /** Primary type when consistent, otherwise mixed */
  group: FlagGroup | 'mixed';
  /** All types present across contexts */
  groups: FlagGroup[];
  /** True when any client has differing values across its environments */
  hasValueMismatch: boolean;
  /** Clients whose values differ across environments (e.g. mobile dev vs prod) */
  mismatchClients: FlagClient[];
  presentIn: number;
  totalContexts: number;
};

export type FlagsApiParams = {
  client: string;
  distribution: string;
  environment: string;
};

export type FlagMetadataStorage = Record<string, FlagMetadata>;

export type ContextFlagsResult = {
  context: FlagContext;
  contextKey: ContextKey;
  flags: Record<string, FlagValue>;
  source: string;
  error?: string;
};

export type FlagsMatrixResponse = {
  contexts: ContextFlagsResult[];
  fetchedAt: string;
  distribution: FlagDistribution;
  metadata: FlagMetadataStorage;
  metadataEnabled: boolean;
  metadataError?: string;
  error?: string;
};
