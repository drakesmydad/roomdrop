/**
 * Lightweight Discord Activities Embedded App SDK bootstrap.
 * Safe to call on GitHub Pages: it no-ops when the Discord SDK is absent.
 */
export interface DiscordBootstrap {
  inDiscord: boolean;
  instanceId?: string;
  guildId?: string;
  channelId?: string;
}

interface DiscordSdkLike {
  ready: () => Promise<void>;
  instanceId?: string;
  guildId?: string | null;
  channelId?: string | null;
}

export async function bootstrapDiscord(): Promise<DiscordBootstrap> {
  const params = new URLSearchParams(window.location.search);
  const frameId = params.get('frame_id');
  const instanceId = params.get('instance_id') ?? undefined;
  if (!frameId && !instanceId) {
    return { inDiscord: false };
  }

  try {
    const importer = new Function('url', 'return import(url)') as (url: string) => Promise<{
      DiscordSDK: new (clientId: string) => DiscordSdkLike;
    }>;
    const mod = await importer('https://cdn.jsdelivr.net/npm/@discord/embedded-app-sdk@1.9.0/+esm');
    const clientId = params.get('client_id') || '000000000000000000';
    const sdk = new mod.DiscordSDK(clientId);
    await sdk.ready();
    return {
      inDiscord: true,
      instanceId: sdk.instanceId ?? instanceId,
      guildId: sdk.guildId ?? undefined,
      channelId: sdk.channelId ?? undefined,
    };
  } catch {
    return { inDiscord: true, instanceId };
  }
}
