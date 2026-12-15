import { useMemo, useState } from 'react'

const WHATSAPP = '2348065704348'

// 100 base colours in everyday names. Each one is expanded into 10 shades.
const FAMILIES = {
  'Whites & Greys':
    'Milk White|F7F4EC;Chalk|EFEDE6;Cream|F5EBC8;Off White|EDE6D6;Ivory|EFE3C2;Silver|C0C2C4;Ash Grey|9A9A98;Grey|8D8D88;Pebble|B9B2A6;Stone|A39E91;Charcoal|3A3B3C;Black|1E1E1F',
  'Browns & Earth':
    'Sand|D8C3A0;Beige|D9C9A3;Biscuit|DDBE95;Khaki|B9A57A;Dust Brown|9C8468;Caramel|B87A3D;Wood Brown|8A6040;Camel|8B5A3C;Cocoa|6B4A3A;Auburn|7A3F2B;Coffee|5A3E2E;Walnut|5B4636;Chocolate|4B2E22;Umber|6E5640;Clay|B0704F;Terracotta|C4623D;Brick Red|A33A2B',
  'Reds & Pinks':
    'Red|D0201A;Tomato Red|E0442C;Blood Red|9C0F12;Cherry|C2183C;Ruby|B0123F;Hibiscus|C8294B;Burgundy|8E1B2C;Wine|6D1730;Maroon|5E1219;Coral|F26B5B;Salmon|F29A8A;Rose Pink|E88BA8;Pink|F3A6C0;Baby Pink|F8D3DD;Blush|F0C9C4',
  'Oranges & Yellows':
    'Peach|F8C8A0;Apricot|F3B07C;Tangerine|F29B3C;Carrot|F08A24;Burnt Orange|D9631E;Orange|E8731A;Rust|A4491F;Copper|B4602E;Bronze|A66E2C;Honey|E0A526;Amber|F5B21B;Sunflower|F2C94C;Butter|F6E27F;Lemon Yellow|F7E34A;Mustard|C8A21A;Gold|C9A227',
  Greens:
    'Mint|BFE8D0;Pear Green|C5D86D;Lime Green|9BD02C;Sage|9DAF8B;Leaf Green|4CAF50;Grass Green|6B9E3A;Avocado|6F8F3A;Kelly Green|3E8E41;Moss|5E7A3A;Olive|6B6E2A;Army Green|4B5320;Emerald|11A36A;Forest Green|1F5A33;Bottle Green|0F4D3A;Teal|1B7F7A;Turquoise|2AB7A9;Aqua|3CC6C6',
  Blues:
    'Baby Blue|BFE0F5;Powder Blue|B6D0E8;Sky Blue|7EC8F0;Cyan|18B6D8;Ocean Blue|1976B8;Steel Blue|4F7A9B;Denim|4A6A92;Peacock Blue|0F6E8C;Azure|2F5D9B;Cobalt Blue|1F4FB5;Royal Blue|2347C8;Indigo|2E2F7A;Prussian Blue|2B3A6B;Navy Blue|15244B',
  Purples:
    'Lavender|D9CCEB;Lilac|C8B3E0;Orchid|B55CC0;Mauve|A98BB0;Violet|7A3FBF;Purple|6A2C91;Plum|5A2A5E;Magenta|C2187A;Fuchsia|D61F8F',
}

// [label, amount, towardWhite]
const LEVELS = [
  ['Pale', 0.84, true],
  ['Very Light', 0.68, true],
  ['Light', 0.5, true],
  ['Soft', 0.32, true],
  ['Bright', 0.14, true],
  ['', 0, true],
  ['Rich', 0.12, false],
  ['Deep', 0.26, false],
  ['Dark', 0.4, false],
  ['Very Dark', 0.56, false],
]

function mix(hex, amount, toWhite) {
  const n = parseInt(hex, 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
    .map((v) => Math.round(toWhite ? v + (255 - v) * amount : v * (1 - amount)))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
}

function hsl(hex) {
  const n = parseInt(hex, 16)
  const r = (n >> 16) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  const l = (mx + mn) / 2
  const d = mx - mn
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  let h = 0
  if (d) {
    h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
    h = (h * 60 + 360) % 360
  }
  return [h, s, l]
}

// Guide only: dark and earthy shades -> exterior, pastels and bright shades -> interior, the rest -> both
function group(hex) {
  const [h, s, l] = hsl(hex)
  if (s < 0.12) return l < 0.3 ? 'exterior' : 'hybrid'
  if (h >= 250 && h <= 345) return 'interior'
  if (s > 0.55 && l > 0.35) return 'interior'
  if (l > 0.75 && s > 0.25) return 'interior'
  if (l < 0.45) return 'exterior'
  if (h >= 10 && h <= 55 && s > 0.2 && l < 0.62) return 'exterior'
  return 'hybrid'
}

const COLOURS = (() => {
  const out = []
  let i = 0
  Object.entries(FAMILIES).forEach(([family, list]) => {
    list.split(';').forEach((item) => {
      const [name, base] = item.split('|')
      LEVELS.forEach(([label, amount, toWhite]) => {
        const hex = amount ? mix(base, amount, toWhite) : base
        i += 1
        out.push({
          name: label ? `${label} ${name}` : name,
          hex: `#${hex}`,
          code: `PB-${String(i).padStart(4, '0')}`,
          family,
          group: group(hex),
        })
      })
    })
  })
  return out
})()

const TABS = [
  ['all', 'All'],
  ['exterior', 'Exterior'],
  ['interior', 'Interior'],
  ['hybrid', 'Both inside & outside'],
]

export default function ColourChart() {
  const [query, setQuery] = useState('')
  const [family, setFamily] = useState('')
  const [tab, setTab] = useState('all')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return COLOURS.filter(
      (c) =>
        (!family || c.family === family) &&
        (!q || `${c.name} ${c.code} ${c.hex}`.toLowerCase().includes(q)),
    )
  }, [query, family])

  const counts = useMemo(() => {
    const c = { all: filtered.length, exterior: 0, interior: 0, hybrid: 0 }
    filtered.forEach((x) => {
      c[x.group] += 1
    })
    return c
  }, [filtered])

  const shown = tab === 'all' ? filtered : filtered.filter((c) => c.group === tab)

  const whatsappLink = (c) =>
    `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(
      `Hi! I would like to use ${c.name} (${c.code}, ${c.hex}) for my painting project.`,
    )}`

  return (
    <section className="mx-auto max-w-6xl px-6 py-12 font-body text-ink">
      <h1 className="font-display text-3xl font-normal tracking-tight sm:text-4xl">Colour chart</h1>
      <p className="mt-2 max-w-xl text-sm text-stone">
        1000 colours to choose from. Tap any colour to send it to us on WhatsApp, and we will mix it for you.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search, e.g. sky blue, cream, PB-0123"
          aria-label="Search colours"
          className="w-full max-w-sm rounded-sm border border-ink/15 bg-canvas px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand/40"
        />
        <select
          value={family}
          onChange={(e) => setFamily(e.target.value)}
          aria-label="Colour family"
          className="rounded-sm border border-ink/15 bg-canvas px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand/40"
        >
          <option value="">All colour families</option>
          {Object.keys(FAMILIES).map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-full border px-4 py-2 text-sm transition-colors ${
              tab === key
                ? 'border-brand bg-brand text-canvas'
                : 'border-ink/15 bg-canvas text-ink hover:border-brand'
            }`}
          >
            {label} ({counts[key]})
          </button>
        ))}
      </div>

      <p className="mt-4 text-xs text-stone">
        Showing {shown.length} colours. Screens show colours slightly differently, so we always confirm with a sample
        before painting. Exterior, interior and both-inside-and-outside is a guide only.
      </p>

      {shown.length === 0 ? (
        <p className="mt-8 text-sm text-stone">No colours match your search. Try another name or clear the filters.</p>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {shown.map((c) => (
            <a
              key={c.code}
              href={whatsappLink(c)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Ask about ${c.name} on WhatsApp`}
              className="group overflow-hidden rounded-sm border border-ink/10 bg-canvas transition-colors hover:border-brand focus:outline-none focus:ring-2 focus:ring-brand/40"
            >
              <div className="h-16" style={{ backgroundColor: c.hex }} />
              <div className="px-2 py-2">
                <p className="text-xs font-medium leading-tight">{c.name}</p>
                <p className="mt-0.5 font-mono text-[10px] text-stone">
                  {c.code} · {c.hex}
                </p>
              </div>
            </a>
          ))}
        </div>
      )}
    </section>
  )
}