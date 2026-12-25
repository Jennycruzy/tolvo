/** Every way a request or a call can end, each with one plain sentence. */
export const SENTENCES = {
  YOU_HUNG_UP: 'You hung up.',
  THEY_HUNG_UP: 'The other side hung up.',
  PAYMENT_STOPPED: 'The payments stopped, so the call ended.',
  DEPOSIT_EMPTY: 'Your deposit ran out. Add more to keep talking.',
  TIME_LIMIT: 'This call reached its time limit.',
  NO_ANSWER: 'Nobody answered. You paid nothing.',
  CALL_FAILED: 'The call could not be connected. You paid nothing.',
  SERVICE_RESTARTED: 'Our service restarted and ended the call.',
  BLOCKED_EMERGENCY: 'Tolvo cannot reach emergency services. Use a normal phone.',
  BLOCKED_NUMBER_TYPE: "We don't call premium or satellite numbers.",
  BAD_NUMBER: "That doesn't look like a full phone number. Start with + and the country code.",
  COUNTRY_CLOSED: "We don't call this country yet.",
  NUMBER_BLOCKED: 'That number has asked us never to call it.',
  LISTED_LINE: "That is a company's public line, so it stays in our directory.",
  NUMBER_LIMIT: 'That number has been called enough for today.',
  NUMBER_RESTING: 'That number was called a moment ago. Wait two minutes and try again.',
  TEST_LIMIT: "You've used today's test calls. The echo line still works.",
  HOUR_FULL: "Our phone company allows a few real calls an hour, and this hour's are used. The echo line works now.",
  YOUR_HOUR: "You've made four real calls in the last hour, which is the most for one visitor. The echo line still works.",
  LINES_BUSY: 'All our phone lines are in use. Try the echo line, or wait a few minutes.',
  REAL_CALLS_OFF: 'Real calls are switched off right now. The echo line still works.',
  TYPED_CALLS_OFF: 'Only the public lines and the echo line can be called right now.',
  PHONE_COMPANY_DOWN: "The phone network isn't answering us. Your money hasn't moved.",
  PRICE_TOO_OLD: "We couldn't get a fresh price, so we didn't start the call.",
  DEPOSIT_UNKNOWN: "We can't find that deposit.",
  DEPOSIT_REFUSED: "That deposit isn't set up the way we need, so it can't pay for calls.",
  DEPOSIT_CLOSING: "This deposit is being returned, so it can't pay for calls.",
  DEPOSIT_LOW: 'Your deposit is too small for a call. Add more first.',
  DEPOSIT_IN_CALL: 'This deposit is already paying for a call.',
  QUOTE_GONE: 'That price has expired. Ask for a new one.',
  SERVICE_GONE: 'You switched our service off for this deposit.',
  BAD_REQUEST: "We couldn't read that request.",
  TOO_MANY: 'Too many requests. Wait a minute and try again.',
} as const;

export type Code = keyof typeof SENTENCES;

export class Refusal extends Error {
  readonly code: Code;
  constructor(code: Code) {
    super(SENTENCES[code]);
    this.code = code;
  }
}
