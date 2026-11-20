import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { HttpError, requireStaff } from '@/lib/auth';
import { route } from '@/lib/api';

export const runtime = 'nodejs';

/**
 * Renders QR codes server-side so printed table cards never depend on a
 * third-party image service. Restricted to staff to keep it from being
 * used as an open image generator.
 */
export const GET = route(async (request: Request) => {
  await requireStaff(['manager', 'waiter']);

  const url = new URL(request.url);
  const data = url.searchParams.get('data');
  if (!data || data.length > 600) throw new HttpError(422, 'A short URL is required.', 'invalid_qr');

  const png = await QRCode.toBuffer(data, {
    type: 'png',
    margin: 1,
    width: 640,
    errorCorrectionLevel: 'M',
  });

  return new NextResponse(new Uint8Array(png), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, max-age=3600',
      ...(url.searchParams.get('download') ? { 'Content-Disposition': 'attachment; filename="table-qr.png"' } : {}),
    },
  });
});
