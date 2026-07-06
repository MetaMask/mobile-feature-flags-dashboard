import type {
  ContextFlagsResult,
  ContextKey,
  FlagByName,
  FlagClient,
  FlagContext,
  FlagEnvironment,
  FlagGroup,
  FlagMetadataStorage,
  FlagValue,
  FlagVariant,
  RawFlagEntry,
} from './types';

export const FLAGS_API_URL =
  'https://client-config.api.cx.metamask.io/v1/flags';

export const FLAG_DISTRIBUTION = 'main' as const;
export const FLAG_CLIENTS: FlagClient[] = ['mobile', 'extension'];
export const FLAG_ENVIRONMENTS: FlagEnvironment[] = ['dev', 'prod', 'test'];

export const DEFAULT_FLAGS_PARAMS = {
  client: 'mobile',
  distribution: FLAG_DISTRIBUTION,
  environment: 'prod',
} as const;

export const STALE_DAYS_THRESHOLD = 180;

export function buildFlagsUrl(
  params: Record<string, string> = DEFAULT_FLAGS_PARAMS,
): string {
  const search = new URLSearchParams(params);
  return `${FLAGS_API_URL}?${search.toString()}`;
}

export function getContextKey(
  client: FlagClient,
  environment: FlagEnvironment,
): ContextKey {
  return `${client}/${environment}`;
}

export function parseContextKey(contextKey: ContextKey): FlagContext {
  const [client, environment] = contextKey.split('/') as [
    FlagClient,
    FlagEnvironment,
  ];

  return {
    client,
    environment,
    distribution: FLAG_DISTRIBUTION,
  };
}

export function getAllContexts(
  clients: FlagClient[] = FLAG_CLIENTS,
  environments: FlagEnvironment[] = FLAG_ENVIRONMENTS,
): FlagContext[] {
  return clients.flatMap((client) =>
    environments.map((environment) => ({
      client,
      environment,
      distribution: FLAG_DISTRIBUTION,
    })),
  );
}

export function parseFlagsResponse(
  raw: RawFlagEntry[],
): Record<string, FlagValue> {
  return raw.reduce<Record<string, FlagValue>>((accumulator, entry) => {
    const [name, value] = Object.entries(entry)[0] ?? [];
    if (name) {
      accumulator[name] = value;
    }
    return accumulator;
  }, {});
}

export const FLAG_GROUPS: FlagGroup[] = [
  'boolean',
  'threshold',
  'config',
  'other',
];

export function isThresholdFlag(value: FlagValue): boolean {
  return Array.isArray(value);
}

export function isBooleanFlag(value: FlagValue): boolean {
  return typeof value === 'boolean';
}

export function isConfigFlag(value: FlagValue): boolean {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function getFlagGroup(value: FlagValue): FlagGroup {
  if (isBooleanFlag(value)) {
    return 'boolean';
  }

  if (isThresholdFlag(value)) {
    return 'threshold';
  }

  if (isConfigFlag(value)) {
    return 'config';
  }

  return 'other';
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(value);
}

export function valuesAreEqual(
  left: FlagValue | null,
  right: FlagValue | null,
): boolean {
  if (left === null || right === null) {
    return left === right;
  }

  return stableStringify(left) === stableStringify(right);
}

export function getClientValueMismatchClients(
  variants: FlagVariant[],
  clients: FlagClient[] = FLAG_CLIENTS,
): FlagClient[] {
  return clients.filter((client) =>
    clientHasValueMismatchAcrossEnvironments(variants, client),
  );
}

export function clientHasValueMismatchAcrossEnvironments(
  variants: FlagVariant[],
  client: FlagClient,
): boolean {
  const clientVariants = variants.filter(
    (variant) => variant.context.client === client,
  );

  if (clientVariants.length <= 1) {
    return false;
  }

  const presentVariants = clientVariants.filter((variant) => variant.present);

  if (presentVariants.length === 0) {
    return false;
  }

  if (presentVariants.length < clientVariants.length) {
    return true;
  }

  const [firstValue, ...remainingValues] = presentVariants.map(
    (variant) => variant.value,
  );

  return remainingValues.some(
    (value) => !valuesAreEqual(firstValue, value),
  );
}

export function buildFlagVariant(
  context: FlagContext,
  value: FlagValue | undefined,
): FlagVariant {
  const contextKey = getContextKey(context.client, context.environment);
  const present = value !== undefined;
  const group = present ? getFlagGroup(value) : 'other';

  return {
    context,
    contextKey,
    value: present ? value : null,
    present,
    group,
  };
}

export function groupFlagsByName(
  contextResults: ContextFlagsResult[],
  metadata: FlagMetadataStorage = {},
): FlagByName[] {
  const flagNames = new Set<string>();

  for (const result of contextResults) {
    for (const name of Object.keys(result.flags)) {
      flagNames.add(name);
    }
  }

  return [...flagNames]
    .map((name) => {
      const variants = contextResults.map((result) =>
        buildFlagVariant(
          result.context,
          result.flags[name],
        ),
      );

      const presentVariants = variants.filter((variant) => variant.present);
      const groups = [
        ...new Set(presentVariants.map((variant) => variant.group)),
      ].sort();
      const group: FlagByName['group'] =
        groups.length === 0
          ? 'other'
          : groups.length === 1
            ? groups[0]
            : 'mixed';

      const mismatchClients = getClientValueMismatchClients(variants);
      const hasValueMismatch = mismatchClients.length > 0;

      return {
        name,
        metadata: metadata[name] ?? null,
        variants,
        group,
        groups,
        hasValueMismatch,
        mismatchClients,
        presentIn: presentVariants.length,
        totalContexts: variants.length,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

export function getDaysBetween(start: Date, end: Date): number {
  const millisecondsPerDay = 1000 * 60 * 60 * 24;
  const difference = end.getTime() - start.getTime();
  return Math.max(0, Math.floor(difference / millisecondsPerDay));
}

export function formatDuration(days: number): string {
  if (days === 0) {
    return 'Less than 1 day';
  }

  if (days === 1) {
    return '1 day';
  }

  if (days < 30) {
    return `${days} days`;
  }

  const months = Math.floor(days / 30);
  const remainingDays = days % 30;

  if (days < 365) {
    return remainingDays > 0
      ? `${months} mo ${remainingDays} d`
      : `${months} mo`;
  }

  const years = Math.floor(days / 365);
  const remainingAfterYears = days % 365;
  const remainingMonths = Math.floor(remainingAfterYears / 30);

  return remainingMonths > 0
    ? `${years} yr ${remainingMonths} mo`
    : `${years} yr`;
}

export function formatContextLabel(contextKey: ContextKey): string {
  const { client, environment } = parseContextKey(contextKey);
  return `${client} / ${environment}`;
}
