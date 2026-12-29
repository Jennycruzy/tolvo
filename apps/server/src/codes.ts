/** Every way a request or a call can end, each with one plain sentence. */
export const SENTENCES = {
  YOU_HUNG_UP: 'You hung up.',
  THEY_HUNG_UP: 'The other side hung up.',
  PAYMENT_STOPPED: 'The payments stopped, so the call ended.',
  DEPOSIT_EMPTY: 'Your deposit ran out. Add more to keep talking.',
  LINE_STOPPED: 'The company stopped paying for this line, so the call ended.',
  CARRIED_ON: 'The free part ended, and the call carried on.',
  CANNOT_CARRY_ON: "This call can't carry on with your own money.",
  TOO_LATE_TO_CARRY_ON: 'The free part is nearly over, so there is no time left to set your own money aside. Call again to carry on.',
  NOT_NEEDED: 'The call ended before the caller had to pay.',
  PASS_USED_UP: 'This free pass has no time left on it.',
  PASS_EXPIRED: 'This free pass has expired. Ask for a new link.',
  PASS_REFUSED: "That free pass isn't one this company signed.",
  PASS_IN_CALL: 'This free pass is already on a call.',
  POOL_UNKNOWN: "We can't find that company's line.",
  POOL_REFUSED: "That company's line isn't set up the way we need, so it can't pay for calls.",
  POOL_EMPTY: "The money for this line is used up, or set aside for other calls. Try again in a few minutes.",
  POOL_CLOSED: 'The company has stopped paying for this line.',
  HOLD_FAILED: "We couldn't set the money aside on Stellar, so the phone never rang. Try again.",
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
  NOT_YOUR_LINE: "That number is a public line in our directory. Use a phone that is yours.",
  CODES_SPENT: "We've rung all the new lines we can today. Try again tomorrow, or pick one of the lines here.",
  CODE_WRONG: "That isn't the code we read out. Try again.",
  CODE_GONE: 'That code no longer works. Ask us to ring you again.',
  NUMBER_LIMIT: 'That number has been called enough for today.',
  NUMBER_RESTING: 'That number was called a moment ago. Wait two minutes and try again.',
  TEST_LIMIT: "You've dialled as many numbers as one visitor can today. The lines on our list still work.",
  DAY_SPENT: "Today's money for real calls is used up for everyone. The echo line still works.",
  HOUR_FULL: "Our phone company allows a few real calls an hour, and this hour's are used. The echo line works now.",
  YOUR_HOUR: "You've made four real calls in the last hour, which is the most for one visitor. The echo line still works.",
  LINES_BUSY: 'All our phone lines are in use. Try the echo line, or wait a few minutes.',
  REAL_CALLS_OFF: 'Real calls are switched off right now. The echo line still works.',
  LISTED_ONLY: 'Only numbers in our directory can be dialled right now.',
  FEES_SPENT: "We've paid all the network fees we can for new visitors today. Taking your money back still works. Try again tomorrow.",
  TYPED_CALLS_OFF: 'Only the public lines and the echo line can be called right now.',
  PHONE_COMPANY_DOWN: "The phone network isn't answering us. Your money hasn't moved.",
  PRICE_TOO_OLD: "We couldn't get a fresh price, so we didn't start the call.",
  DEPOSIT_UNKNOWN: "We can't find that deposit.",
  DEPOSIT_REFUSED: "That deposit isn't set up the way we need, so it can't pay for calls.",
  DEPOSIT_CLOSING: "This deposit is being returned, so it can't pay for calls.",
  DEPOSIT_LOW: 'Your deposit is too small for a call. Add more first.',
  DEPOSIT_FULL: "That would put more than $5 in this deposit, which is the most we take.",
  BILL_WAITING: 'Your last call is still being paid for on Stellar. Try again in a minute.',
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
