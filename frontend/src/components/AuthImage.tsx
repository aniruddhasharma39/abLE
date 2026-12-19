import { useEffect, useState } from 'react';
import { resolveApiUrl } from '../api/client';

interface AuthImageProps {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  loading?: 'lazy' | 'eager';
}

export function AuthImage({ src, alt, className, style, loading = 'eager' }: AuthImageProps) {
  const targetUrl = resolveApiUrl(src);
  const [resolvedSrc, setResolvedSrc] = useState(targetUrl);
  const [triedAuth, setTriedAuth] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setResolvedSrc(resolveApiUrl(src));
    setTriedAuth(false);
    setFailed(false);
  }, [src]);

  useEffect(() => {
    return () => {
      if (resolvedSrc.startsWith('blob:')) {
        URL.revokeObjectURL(resolvedSrc);
      }
    };
  }, [resolvedSrc]);

  if (failed || !src) {
    return null;
  }

  const handleError = () => {
    if (triedAuth) {
      setFailed(true);
      return;
    }
    setTriedAuth(true);
    const token = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_token') : null;
    if (!token) {
      setFailed(true);
      return;
    }
    void fetch(targetUrl, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        if (!res.ok) throw new Error('Image fetch failed');
        return res.blob();
      })
      .then((blob) => {
        const objectUrl = URL.createObjectURL(blob);
        setResolvedSrc(objectUrl);
      })
      .catch(() => setFailed(true));
  };

  return <img src={resolvedSrc} alt={alt} className={className} style={style} loading={loading} onError={handleError} />;
}
