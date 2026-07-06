import { STALE_DAYS_THRESHOLD, getDaysBetween } from './flags';
import type { FlagMetadata, FlagMetadataStorage } from './types';

const LAUNCHDARKLY_API_URL = 'https://app.launchdarkly.com/api/v2/flags';
const DEFAULT_PROJECT_KEYS = ['metamask-client-config-api-mobile'];

type LaunchDarklyMaintainer = {
  firstName?: string;
  lastName?: string;
  email?: string;
};

type LaunchDarklyEnvironment = {
  lastModified?: number;
};

type LaunchDarklyFlag = {
  key?: string;
  name?: string;
  description?: string;
  _maintainer?: LaunchDarklyMaintainer;
  environments?: Record<string, LaunchDarklyEnvironment>;
};

type LaunchDarklyFlagsResponse = {
  items?: LaunchDarklyFlag[];
  _links?: {
    next?: {
      href?: string;
    };
  };
};

export function isLaunchDarklyConfigured(): boolean {
  return Boolean(process.env.LAUNCHDARKLY_API_KEY);
}

function getLaunchDarklyProjectKeys(): string[] {
  const rawProjectKeys =
    process.env.LAUNCHDARKLY_PROJECT_KEYS ??
    process.env.LAUNCHDARKLY_PROJECT_KEY;

  if (!rawProjectKeys) {
    return DEFAULT_PROJECT_KEYS;
  }

  const projectKeys = rawProjectKeys
    .split(',')
    .map((projectKey) => projectKey.trim())
    .filter(Boolean);

  return projectKeys.length > 0 ? projectKeys : DEFAULT_PROJECT_KEYS;
}

function buildLaunchDarklyUrl(projectKey: string): string {
  const url = new URL(`${LAUNCHDARKLY_API_URL}/${projectKey}`);
  url.searchParams.set('limit', '100');
  return url.toString();
}

function resolveLaunchDarklyUrl(href: string): string {
  return new URL(href, 'https://app.launchdarkly.com').toString();
}

function getMostRecentEnvironmentUpdate(
  environments: Record<string, LaunchDarklyEnvironment> | undefined,
): { environment: string | null; updatedAt: string | null } {
  let mostRecentEnvironment: string | null = null;
  let mostRecentTimestamp: number | null = null;

  for (const [environment, environmentData] of Object.entries(
    environments ?? {},
  )) {
    const lastModified = environmentData.lastModified;

    if (
      typeof lastModified === 'number' &&
      (mostRecentTimestamp === null || lastModified > mostRecentTimestamp)
    ) {
      mostRecentEnvironment = environment;
      mostRecentTimestamp = lastModified;
    }
  }

  return {
    environment: mostRecentEnvironment,
    updatedAt:
      mostRecentTimestamp === null
        ? null
        : new Date(mostRecentTimestamp).toISOString(),
  };
}

function buildMaintainer(maintainer: LaunchDarklyMaintainer | undefined) {
  const name = [maintainer?.firstName, maintainer?.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();

  return {
    name: name || 'Unknown',
    email: maintainer?.email ?? 'Unknown',
  };
}

function buildFlagMetadata(
  flag: LaunchDarklyFlag,
  projectKey: string,
  now = new Date(),
): FlagMetadata | null {
  if (!flag.key) {
    return null;
  }

  const { environment, updatedAt } = getMostRecentEnvironmentUpdate(
    flag.environments,
  );
  const daysSinceLastMaintained = updatedAt
    ? getDaysBetween(new Date(updatedAt), now)
    : null;

  return {
    key: flag.key,
    name: flag.name ?? flag.key,
    description: flag.description ?? '',
    maintainer: buildMaintainer(flag._maintainer),
    mostRecentUpdateAt: updatedAt,
    mostRecentEnvironment: environment,
    daysSinceLastMaintained,
    isStale:
      daysSinceLastMaintained !== null &&
      daysSinceLastMaintained >= STALE_DAYS_THRESHOLD,
    projectKey,
  };
}

async function fetchProjectMetadata(
  projectKey: string,
): Promise<FlagMetadataStorage> {
  const token = process.env.LAUNCHDARKLY_API_KEY;
  const metadata: FlagMetadataStorage = {};
  let nextUrl: string | null = buildLaunchDarklyUrl(projectKey);

  while (nextUrl) {
    const response = await fetch(nextUrl, {
      headers: {
        Authorization: token ?? '',
        'Content-Type': 'application/json',
      },
      next: { revalidate: 300 },
    });

    if (!response.ok) {
      throw new Error(
        `Failed to fetch LaunchDarkly flags for ${projectKey} (${response.status})`,
      );
    }

    const payload = (await response.json()) as LaunchDarklyFlagsResponse;

    const flagsWithEnvironmentDetails = await Promise.all(
      (payload.items ?? []).map((flag) =>
        fetchFlagDetails(projectKey, flag).catch(() => flag),
      ),
    );

    for (const flag of flagsWithEnvironmentDetails) {
      const flagMetadata = buildFlagMetadata(flag, projectKey);

      if (!flagMetadata) {
        continue;
      }

      const existing = metadata[flagMetadata.key];
      if (
        !existing ||
        (flagMetadata.mostRecentUpdateAt &&
          (!existing.mostRecentUpdateAt ||
            flagMetadata.mostRecentUpdateAt > existing.mostRecentUpdateAt))
      ) {
        metadata[flagMetadata.key] = flagMetadata;
      }
    }

    nextUrl = payload._links?.next?.href
      ? resolveLaunchDarklyUrl(payload._links.next.href)
      : null;
  }

  return metadata;
}

async function fetchFlagDetails(
  projectKey: string,
  flag: LaunchDarklyFlag,
): Promise<LaunchDarklyFlag> {
  if (!flag.key) {
    return flag;
  }

  const response = await fetch(
    `${LAUNCHDARKLY_API_URL}/${projectKey}/${encodeURIComponent(flag.key)}`,
    {
      headers: {
        Authorization: process.env.LAUNCHDARKLY_API_KEY ?? '',
        'Content-Type': 'application/json',
      },
      next: { revalidate: 300 },
    },
  );

  if (!response.ok) {
    throw new Error(
      `Failed to fetch LaunchDarkly flag ${flag.key} for ${projectKey} (${response.status})`,
    );
  }

  return (await response.json()) as LaunchDarklyFlag;
}

export async function fetchLaunchDarklyMetadata(): Promise<FlagMetadataStorage> {
  if (!isLaunchDarklyConfigured()) {
    return {};
  }

  const projectMetadata = await Promise.all(
    getLaunchDarklyProjectKeys().map((projectKey) =>
      fetchProjectMetadata(projectKey),
    ),
  );

  return projectMetadata.reduce<FlagMetadataStorage>(
    (combinedMetadata, metadata) => {
      for (const [key, flagMetadata] of Object.entries(metadata)) {
        const existing = combinedMetadata[key];
        if (
          !existing ||
          (flagMetadata.mostRecentUpdateAt &&
            (!existing.mostRecentUpdateAt ||
              flagMetadata.mostRecentUpdateAt > existing.mostRecentUpdateAt))
        ) {
          combinedMetadata[key] = flagMetadata;
        }
      }

      return combinedMetadata;
    },
    {},
  );
}
