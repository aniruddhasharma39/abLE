export type EmbedHost = 'YOUTUBE' | 'VIMEO' | 'SOUNDCLOUD' | 'INSTAGRAM';

export interface ParsedEmbed {
  host: EmbedHost;
  originalUrl: string;
  embedUrl: string;
}

export interface OEmbedValidator {
  validate(url: string, host: EmbedHost): Promise<{ ok: boolean; reason?: string }>;
}

export const devOEmbedValidator: OEmbedValidator = {
  async validate(url: string): Promise<{ ok: boolean; reason?: string }> {
    if (url.includes('broken') || url.includes('404')) {
      return { ok: false, reason: 'Embed URL could not be reached via oEmbed.' };
    }
    return { ok: true };
  },
};

export function parseAndValidateEmbedUrl(rawUrl: string): { ok: true; value: ParsedEmbed } | { ok: false; reason: string } {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: 'Please enter a valid URL starting with https://.' };
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, reason: 'Only https:// links are supported.' };
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, '');

  // YouTube (youtube.com, youtu.be, youtube-nocookie.com)
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com' || host === 'youtu.be') {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = url.pathname.split('/').filter(Boolean)[0] ?? '';
    } else if (url.pathname.startsWith('/embed/')) {
      videoId = url.pathname.split('/')[2] ?? '';
    } else if (url.pathname.startsWith('/shorts/')) {
      videoId = url.pathname.split('/')[2] ?? '';
    } else {
      videoId = url.searchParams.get('v') ?? '';
    }
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) {
      return { ok: false, reason: 'Could not extract a valid YouTube video ID.' };
    }
    return {
      ok: true,
      value: {
        host: 'YOUTUBE',
        originalUrl: url.toString(),
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`,
      },
    };
  }

  // Vimeo (vimeo.com, player.vimeo.com)
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const parts = url.pathname.split('/').filter(Boolean);
    const idCandidate = host === 'player.vimeo.com' && parts[0] === 'video' ? parts[1] : parts[0];
    if (!idCandidate || !/^\d{4,15}$/.test(idCandidate)) {
      return { ok: false, reason: 'Could not extract a valid Vimeo video ID.' };
    }
    return {
      ok: true,
      value: {
        host: 'VIMEO',
        originalUrl: url.toString(),
        embedUrl: `https://player.vimeo.com/video/${idCandidate}?dnt=1`,
      },
    };
  }

  // SoundCloud
  if (host === 'soundcloud.com' || host === 'm.soundcloud.com') {
    if (url.pathname.split('/').filter(Boolean).length < 2) {
      return { ok: false, reason: 'Please link directly to a SoundCloud track or playlist.' };
    }
    return {
      ok: true,
      value: {
        host: 'SOUNDCLOUD',
        originalUrl: url.toString(),
        embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(url.toString())}&auto_play=false`,
      },
    };
  }

  // Instagram Reels / Posts
  if (host === 'instagram.com') {
    const parts = url.pathname.split('/').filter(Boolean);
    if ((parts[0] !== 'reel' && parts[0] !== 'p') || !parts[1]) {
      return { ok: false, reason: 'Only Instagram Reel or Post links are supported.' };
    }
    return {
      ok: true,
      value: {
        host: 'INSTAGRAM',
        originalUrl: url.toString(),
        embedUrl: `https://www.instagram.com/${parts[0]}/${parts[1]}/embed`,
      },
    };
  }

  return {
    ok: false,
    reason: 'Unsupported host. Only YouTube, Vimeo, SoundCloud, and Instagram links are allowed.',
  };
}

export function checkEmbedAccessibility(
  transcriptUrl?: string | null,
  description?: string | null,
): { warning?: string } {
  if (!transcriptUrl?.trim() && !description?.trim()) {
    return {
      warning:
        'Accessibility notice: Deaf and hard-of-hearing visitors rely on captions or transcripts. Consider adding a transcript URL or text description.',
    };
  }
  return {};
}
