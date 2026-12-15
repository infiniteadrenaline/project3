'use client';

import { useRef, useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { api, errorMessage } from '@/lib/client';

export function MediaUrlField({
  slug,
  label,
  value,
  onChange,
  video = false,
  hint,
}: {
  slug: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  video?: boolean;
  hint?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const upload = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const allowed = video
        ? ['video/mp4', 'video/webm', 'image/gif', 'image/jpeg', 'image/png', 'image/webp']
        : ['image/gif', 'image/jpeg', 'image/png', 'image/webp'];
      if (!allowed.includes(file.type)) throw new Error(video ? 'Choose an MP4, WebM, GIF or image.' : 'Choose a GIF or image.');
      const signed = await api<{ uploadUrl: string; publicUrl: string }>(`/api/manager/${slug}/media-upload`, {
        method: 'POST',
        body: { fileName: file.name, contentType: file.type, size: file.size },
      });
      const response = await fetch(signed.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!response.ok) throw new Error('The file could not be uploaded to Neon Storage. Check the bucket CORS settings and storage credentials.');
      onChange(signed.publicUrl);
      toast.push(`${label} uploaded`, 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="space-y-2">
      <Field label={label} hint={hint}>
        <Input value={value} onChange={(event) => onChange(event.target.value)} placeholder="https://…" />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="secondary" loading={busy} onClick={() => input.current?.click()}>
          {value ? 'Upload replacement' : 'Upload from computer'}
        </Button>
        {value ? <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => onChange('')}>Remove</Button> : null}
        <input
          ref={input}
          type="file"
          accept={video ? 'video/mp4,video/webm,image/gif,image/jpeg,image/png,image/webp' : 'image/gif,image/jpeg,image/png,image/webp'}
          className="sr-only"
          onChange={(event) => void upload(event.target.files?.[0])}
        />
      </div>
    </div>
  );
}
