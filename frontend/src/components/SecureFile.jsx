import { useEffect, useState } from 'react';
import { fetchBlob } from '../lib/api';

/** Files are tenant-protected, so they are fetched with the bearer token and shown from a blob URL. */
export function useBlobUrl(fileKey) {
  const [state, setState] = useState({ url: null, type: null, error: false });
  useEffect(() => {
    if (!fileKey) {
      setState({ url: null, type: null, error: false });
      return undefined;
    }
    let objectUrl;
    let cancelled = false;
    setState({ url: null, type: null, error: false });
    fetchBlob(fileKey)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ url: objectUrl, type: blob.type || '', error: false });
      })
      .catch(() => !cancelled && setState({ url: null, type: null, error: true }));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileKey]);
  return state;
}

export default function SecureFile({ fileKey, alt, className = '' }) {
  const { url, type, error } = useBlobUrl(fileKey);
  if (!fileKey) return null;
  if (error) return <p className="text-sm text-red-600">Could not load the file.</p>;
  if (!url) return <p className="text-sm text-ink-500">Loading file…</p>;
  if (type === 'application/pdf') {
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="font-semibold text-brand-700 underline"
      >
        Open PDF
      </a>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      className={`max-h-72 rounded-xl border border-ink-100 object-contain ${className}`}
    />
  );
}
