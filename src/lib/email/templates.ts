export type EmailEvent =
  | 'label_created'
  | 'in_transit'
  | 'out_for_delivery'
  | 'delivered'
  | 'exception'
  | 'returned'
  | 'return_created'

export type EmailAudience = 'shipper' | 'recipient'

export type ShipmentEmailPayload = {
  audience: EmailAudience
  event: EmailEvent
  recipientName: string
  contactName: string
  trackingNumber: string | null
  carrier: string | null
  service: string | null
  trackingUrl: string
  eta: string | null
  statusDetail: string | null
  companyName: string
  isReturn: boolean
}

export type RenderedEmail = {
  subject: string
  html: string
  text: string
}

const COLORS = {
  bg: '#f4f5f7',
  card: '#ffffff',
  ink: '#0f172a',
  body: '#475569',
  muted: '#94a3b8',
  border: '#e5e7eb',
  soft: '#f8fafc',
  accent: '#0f766e',
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function layout(input: {
  companyName: string
  preview: string
  eyebrow: string
  title: string
  intro: string
  details?: Array<[string, string]>
  cta?: { label: string; url: string }
  footnote?: string
}) {
  const details = input.details?.length
    ? `<div style="background:${COLORS.soft};border:1px solid ${COLORS.border};border-radius:12px;padding:16px 18px;margin:20px 0;">
        ${input.details
          .map(
            ([label, value], index) => `<div style="display:flex;justify-content:space-between;gap:16px;padding:${index === 0 ? '0' : '8px'} 0 0;font-size:13px;line-height:1.5;">
              <span style="color:${COLORS.muted};">${escapeHtml(label)}</span>
              <span style="color:${COLORS.ink};font-weight:600;text-align:right;">${escapeHtml(value)}</span>
            </div>`,
          )
          .join('')}
      </div>`
    : ''

  const cta = input.cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 8px;">
        <tr><td style="border-radius:10px;background:${COLORS.accent};">
          <a href="${input.cta.url}" style="display:inline-block;padding:12px 20px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;border-radius:10px;">${escapeHtml(input.cta.label)}</a>
        </td></tr>
      </table>`
    : ''

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(input.title)}</title>
</head>
<body style="margin:0;padding:0;background:${COLORS.bg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(input.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.bg};padding:32px 16px;">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:16px;overflow:hidden;">
      <tr><td style="padding:22px 28px;border-bottom:1px solid ${COLORS.border};">
        <span style="font-size:17px;font-weight:700;letter-spacing:-0.02em;color:${COLORS.ink};">${escapeHtml(input.companyName)}</span>
        <span style="font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:${COLORS.muted};margin-left:8px;">Shipping</span>
      </td></tr>
      <tr><td style="padding:28px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${COLORS.accent};margin-bottom:10px;">${escapeHtml(input.eyebrow)}</div>
        <h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;letter-spacing:-0.02em;color:${COLORS.ink};">${escapeHtml(input.title)}</h1>
        <p style="margin:0;font-size:15px;line-height:1.6;color:${COLORS.body};">${escapeHtml(input.intro)}</p>
        ${details}
        ${cta}
        ${
          input.footnote
            ? `<p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:${COLORS.muted};">${escapeHtml(input.footnote)}</p>`
            : ''
        }
      </td></tr>
      <tr><td style="padding:18px 28px;background:${COLORS.soft};border-top:1px solid ${COLORS.border};font-size:11px;line-height:1.6;color:${COLORS.muted};">
        Sent by ${escapeHtml(input.companyName)}. This message includes tracking updates for a shipment addressed to you.
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`
}

export function renderShipmentEmail(
  payload: ShipmentEmailPayload,
): RenderedEmail {
  const company = payload.companyName
  const who = payload.audience === 'recipient' ? payload.contactName : payload.recipientName
  const isRecipient = payload.audience === 'recipient'
  const tracking = payload.trackingNumber ?? ''

  const copy: Record<
    EmailEvent,
    {
      eyebrow: string
      recipientTitle: string
      shipperTitle: string
      recipientIntro: string
      shipperIntro: string
      cta: string
      footnote?: string
    }
  > = {
    label_created: {
      eyebrow: 'Label created',
      recipientTitle: 'A package is on its way to you',
      shipperTitle: 'Label created',
      recipientIntro: `${company} created a shipping label for you. Tracking is active as soon as the carrier scans the package.`,
      shipperIntro: `The label for ${payload.contactName} is ready. Tracking updates will arrive here as the carrier scans it.`,
      cta: 'Track package',
    },
    in_transit: {
      eyebrow: 'In transit',
      recipientTitle: 'Your package is moving',
      shipperTitle: 'Shipment in transit',
      recipientIntro: 'The carrier has your package and it is on the way.',
      shipperIntro: `The shipment to ${payload.contactName} is in transit.`,
      cta: 'View tracking',
    },
    out_for_delivery: {
      eyebrow: 'Out for delivery',
      recipientTitle: 'Your package is out for delivery',
      shipperTitle: 'Out for delivery',
      recipientIntro: 'The carrier is delivering your package today.',
      shipperIntro: `The shipment to ${payload.contactName} is out for delivery.`,
      cta: 'View tracking',
    },
    delivered: {
      eyebrow: 'Delivered',
      recipientTitle: 'Your package was delivered',
      shipperTitle: 'Shipment delivered',
      recipientIntro: 'The carrier marked your package as delivered. If you cannot find it, check around your delivery location.',
      shipperIntro: `The shipment to ${payload.contactName} was delivered.`,
      cta: 'View delivery',
      footnote: 'Keep this email for your records.',
    },
    exception: {
      eyebrow: 'Delivery exception',
      recipientTitle: 'There is a delay with your package',
      shipperTitle: 'Delivery exception',
      recipientIntro: 'The carrier reported an issue with this delivery. Tracking may have more detail.',
      shipperIntro: `The carrier reported an exception for ${payload.contactName}. Review tracking and follow up if needed.`,
      cta: 'Review tracking',
    },
    returned: {
      eyebrow: 'Returned',
      recipientTitle: 'Your package is being returned',
      shipperTitle: 'Shipment returned',
      recipientIntro: 'The carrier is returning this package to the sender.',
      shipperIntro: `The shipment to ${payload.contactName} is being returned.`,
      cta: 'View tracking',
    },
    return_created: {
      eyebrow: 'Return label',
      recipientTitle: 'A return label is ready',
      shipperTitle: 'Return label created',
      recipientIntro: 'A return label has been created for you. Open the tracking page to download it.',
      shipperIntro: `A return label for ${payload.contactName} was created.`,
      cta: 'Get return label',
    },
  }

  const entry = copy[payload.event]
  const title = isRecipient ? entry.recipientTitle : entry.shipperTitle
  const intro = isRecipient ? entry.recipientIntro : entry.shipperIntro

  const details: Array<[string, string]> = []
  if (tracking) details.push(['Tracking', tracking])
  if (payload.carrier) details.push(['Carrier', payload.carrier])
  if (payload.service) details.push(['Service', payload.service])
  if (payload.eta) details.push(['Estimated delivery', payload.eta])
  if (payload.statusDetail) details.push(['Latest update', payload.statusDetail])

  const subject =
    payload.event === 'label_created'
      ? isRecipient
        ? `A package is on its way to you${tracking ? ` · ${tracking}` : ''}`
        : `Label created for ${payload.contactName}`
      : payload.event === 'delivered'
        ? isRecipient
          ? 'Your package was delivered'
          : `Delivered: ${payload.contactName}`
        : payload.event === 'exception'
          ? 'Delivery exception on your package'
          : payload.event === 'return_created'
            ? 'Your return label is ready'
            : isRecipient
              ? `Tracking update for your package${tracking ? ` · ${tracking}` : ''}`
              : `${entry.shipperTitle}: ${payload.contactName}`

  const html = layout({
    companyName: company,
    preview: `${title}${tracking ? ` · ${tracking}` : ''}`,
    eyebrow: entry.eyebrow,
    title,
    intro,
    details,
    cta: { label: entry.cta, url: payload.trackingUrl },
    footnote: entry.footnote,
  })

  const text = [
    title,
    '',
    `Hi ${who},`,
    intro,
    '',
    ...details.map(([label, value]) => `${label}: ${value}`),
    '',
    `${entry.cta}: ${payload.trackingUrl}`,
    '',
    `Sent by ${company}.`,
  ].join('\n')

  return { subject, html, text }
}

export function renderSystemEmail(input: {
  kind: 'invite' | 'reset' | 'test'
  name: string
  url?: string
  companyName: string
  inviterName?: string
  expiresIn?: string
}): RenderedEmail {
  if (input.kind === 'test') {
    return {
      subject: `${input.companyName} email test`,
      html: layout({
        companyName: input.companyName,
        preview: 'Email sending is working.',
        eyebrow: 'Email test',
        title: 'Email sending is working',
        intro: `This is a test message from ${input.companyName}. If you are reading it, the sender domain and binding are configured correctly.`,
      }),
      text: `Email sending is working. This is a test message from ${input.companyName}.`,
    }
  }

  const isInvite = input.kind === 'invite'
  const title = isInvite ? 'Set up your account' : 'Reset your password'
  const intro = isInvite
    ? `${input.inviterName ?? 'An admin'} invited you to ${input.companyName}. Choose a password to finish setting up your account.`
    : `We received a request to reset the password for your ${input.companyName} account.`

  return {
    subject: isInvite
      ? `You're invited to ${input.companyName}`
      : `Reset your ${input.companyName} password`,
    html: layout({
      companyName: input.companyName,
      preview: title,
      eyebrow: isInvite ? 'Invitation' : 'Password reset',
      title,
      intro,
      cta: {
        label: isInvite ? 'Set up account' : 'Choose a new password',
        url: input.url ?? '#',
      },
      footnote: `This link expires in ${input.expiresIn ?? '24 hours'}. If you did not expect this email, you can ignore it.`,
    }),
    text: [
      title,
      '',
      `Hi ${input.name},`,
      intro,
      '',
      `${isInvite ? 'Set up account' : 'Choose a new password'}: ${input.url ?? ''}`,
      '',
      `This link expires in ${input.expiresIn ?? '24 hours'}.`,
    ].join('\n'),
  }
}
