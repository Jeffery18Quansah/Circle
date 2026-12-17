// The words used in WhatsApp reminders, in each language an organizer can pick for a circle.
//
// English is the original. The others are short on purpose: simple phrases plus a name, an amount and a date.
// HAVE A NATIVE SPEAKER READ a language before real members get it, and fix the phrases here.
// "Round" stays in English, since that's the word the app and the member page show.

export type Language = 'en' | 'pcm' | 'tw' | 'gaa' | 'ee'

interface Words {
  label: string                                            // the language's own name
  hi: (names: string) => string
  pay: (amount: string, circle: string) => string          // to one person, followed by `by` or `today`
  payAll: (circle: string) => string                       // to the group, followed by a list of amounts
  about: (circle: string) => string                        // when only earlier rounds are owed
  today: string
  by: (date: string) => string
  owed: (amount: string, rounds: string) => string         // to one person
  owedAll: (list: string) => string
  thanks: string
  thanksAll: string
}

export const WORDS: Record<Language, Words> = {
  en: {
    label: 'English',
    hi: (n) => `Hi ${n} 👋`,
    pay: (a, c) => `Please pay ${a} for *${c}*.`,
    payAll: (c) => `Contributions for *${c}*:`,
    about: (c) => `A reminder about *${c}*.`,
    today: 'Due today.',
    by: (d) => `Due ${d}.`,
    owed: (a, r) => `Still owed from round ${r}: ${a}.`,
    owedAll: (l) => `Owed from earlier rounds: ${l}`,
    thanks: 'Thank you!',
    thanksAll: 'Thank you!',
  },
  pcm: {
    label: 'Pidgin',
    hi: (n) => `${n}, how far 👋`,
    pay: (a, c) => `Abeg pay ${a} for *${c}*.`,
    payAll: (c) => `Abeg, *${c}* money dey wait:`,
    about: (c) => `Small reminder about *${c}*.`,
    today: 'Na today be the last day.',
    by: (d) => `Last day: ${d}.`,
    owed: (a, r) => `You still dey owe from round ${r}: ${a}.`,
    owedAll: (l) => `Wey still dey owe: ${l}`,
    thanks: 'Thank you!',
    thanksAll: 'Thank you all!',
  },
  tw: {
    label: 'Twi',
    hi: (n) => `Agoo ${n} 👋`,
    pay: (a, c) => `Yɛsrɛ wo, tua ${a} ma *${c}*.`,
    payAll: (c) => `Yɛsrɛ mo, montua *${c}* sika no:`,
    about: (c) => `Yɛrekae mo *${c}* ho asɛm.`,
    today: 'Ɛnnɛ ne da a etwa to.',
    by: (d) => `Da a etwa to: ${d}.`,
    owed: (a, r) => `Ɛka a ɛda wo so (round ${r}): ${a}.`,
    owedAll: (l) => `Ɛka a aka: ${l}`,
    thanks: 'Yɛda wo ase!',
    thanksAll: 'Yɛda mo ase!',
  },
  gaa: {
    label: 'Ga',
    hi: (n) => `Agoo ${n} 👋`,
    pay: (a, c) => `Ofainɛ, wo ${a} ha *${c}*.`,
    payAll: (c) => `Nyɛ ofainɛ, nyɛwoa *${c}* shika lɛ:`,
    about: (c) => `Wɔmiikai nyɛ yɛ *${c}* he.`,
    today: 'Ŋmɛnɛ ji naagbee gbi lɛ.',
    by: (d) => `Naagbee gbi: ${d}.`,
    owed: (a, r) => `Nyɔmɔ ni eshwɛ (round ${r}): ${a}.`,
    owedAll: (l) => `Nyɔmɔ ni eshwɛ: ${l}`,
    thanks: 'Oyiwaladɔŋŋ!',
    thanksAll: 'Nyɛyiwaladɔŋŋ!',
  },
  ee: {
    label: 'Ewe',
    hi: (n) => `Agoo ${n} 👋`,
    pay: (a, c) => `Taflatse, xe ${a} na *${c}*.`,
    payAll: (c) => `Taflatse, mixe *${c}* ƒe ga la:`,
    about: (c) => `Míele ŋku ɖom *${c}* dzi na mi.`,
    today: 'Egbee nye ŋkeke mamlɛtɔ.',
    by: (d) => `Ŋkeke mamlɛtɔ: ${d}.`,
    owed: (a, r) => `Fe si susɔ (round ${r}): ${a}.`,
    owedAll: (l) => `Fe si susɔ: ${l}`,
    thanks: 'Akpe!',
    thanksAll: 'Akpe na mi katã!',
  },
}

export const LANGUAGES = Object.keys(WORDS) as Language[]

/** The words for a circle. Circles made before this choice existed use English. */
export const wordsFor = (language?: Language) => WORDS[language ?? 'en'] ?? WORDS.en
