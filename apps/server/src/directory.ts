/**
 * Company and office lines in the US, Canada, Australia, New Zealand and Germany that people abroad often have to phone.
 *
 * Every number was read on the organisation's own website, or an official government page, on the dates
 * below. We have no connection with any of them. An entry whose official page stops showing the number
 * is removed, not guessed at.
 */
export const CHECKED_ON = '2026-12-25';
/** The lines in Australia, New Zealand and Germany were added and read on this day. */
export const CHECKED_LAST = '2026-12-30';

export type Group = 'banks' | 'payments' | 'government' | 'airlines' | 'study' | 'other';

export interface ListedLine {
  name: string;
  group: Group;
  /** What the line is for, in a few plain words. */
  lineFor: string;
  /** Full international form. */
  number: string;
  /** Free to ring from a phone inside the country. */
  tollFree: boolean;
  /** The organisation's page gives this number for callers outside the country. */
  abroad: boolean;
  /** Opening hours as the page states them, or null when it states none. */
  hours: string | null;
  /** The official page that shows the number. */
  source: string;
}

export const LISTED: ListedLine[] = [
  { name: 'Chase', group: 'banks', lineFor: 'Fraud on a checking, savings or debit account, from outside the US', number: '+17132623300', tollFree: false, abroad: true, hours: 'Monday to Friday 8 a.m. to midnight Eastern; weekends 9 a.m. to 6 p.m.', source: 'https://www.chase.com/digital/resources/privacy-security/security/report-fraud' },
  { name: 'Bank of America', group: 'banks', lineFor: 'Bank accounts and debit cards, from outside the US', number: '+13157244022', tollFree: false, abroad: true, hours: 'Monday to Friday 8 a.m. to 11 p.m. Eastern; weekends 8 a.m. to 8 p.m.', source: 'https://www.bankofamerica.com/customer-service/contact-us/international/' },
  { name: 'Wells Fargo', group: 'banks', lineFor: 'Credit cards, from outside the US', number: '+19258257600', tollFree: false, abroad: true, hours: '24 hours a day', source: 'https://www.wellsfargo.com/help/contact-us/' },
  { name: 'Wells Fargo', group: 'banks', lineFor: 'Bank accounts and debit cards', number: '+18008693557', tollFree: true, abroad: false, hours: '24 hours a day', source: 'https://www.wellsfargo.com/help/contact-us/' },
  { name: 'Capital One', group: 'banks', lineFor: 'Credit cards, from outside the US', number: '+18049342001', tollFree: false, abroad: true, hours: null, source: 'https://www.capitalone.com/help-center/contact-us/' },
  { name: 'American Express', group: 'banks', lineFor: 'Card help while outside the US', number: '+13363931111', tollFree: false, abroad: true, hours: null, source: 'https://www.americanexpress.com/us/customer-service/faq.contact-american-express-overseas.html' },
  { name: 'Discover', group: 'banks', lineFor: 'Credit cards, from outside the US', number: '+12248887777', tollFree: false, abroad: true, hours: '24 hours a day', source: 'https://www.discover.com/credit-cards/contact-us/' },
  { name: 'TD Canada Trust', group: 'banks', lineFor: 'Telephone banking, from outside North America', number: '+14169835393', tollFree: false, abroad: true, hours: null, source: 'https://www.td.com/ca/en/personal-banking/contact-us' },
  { name: 'RBC Royal Bank', group: 'banks', lineFor: 'Telephone banking, from outside North America', number: '+15068642275', tollFree: false, abroad: true, hours: null, source: 'https://www.rbcroyalbank.com/customer-service/index.html' },
  { name: 'Scotiabank', group: 'banks', lineFor: 'Account access, from outside Canada and the US', number: '+14167017200', tollFree: false, abroad: true, hours: null, source: 'https://www.scotiabank.com/ca/en/personal/contact-us.html' },
  { name: 'BMO Bank of Montreal', group: 'banks', lineFor: 'Banking, from outside Canada and the US', number: '+15148813845', tollFree: false, abroad: true, hours: null, source: 'https://www.bmo.com/en-ca/main/personal/contact-us/' },
  { name: 'CIBC', group: 'banks', lineFor: 'Telephone banking, from outside Canada and the US', number: '+19024202422', tollFree: false, abroad: true, hours: null, source: 'https://www.cibc.com/en/contact-us.html' },
  { name: 'Charles Schwab', group: 'banks', lineFor: 'Brokerage accounts, from outside the US', number: '+14156677870', tollFree: false, abroad: true, hours: 'Monday 1 a.m. to Saturday 1 a.m. Eastern', source: 'https://international.schwab.com/contact-us' },
  { name: 'Fidelity Investments', group: 'banks', lineFor: 'Brokerage and retirement accounts', number: '+18003433548', tollFree: true, abroad: false, hours: '24 hours a day', source: 'https://www.fidelity.com/customer-service/contact-us' },
  { name: 'Ally Bank', group: 'banks', lineFor: 'Bank accounts, from outside the US', number: '+17572472559', tollFree: false, abroad: true, hours: '24 hours a day', source: 'https://www.ally.com/contact-us/' },
  { name: 'HSBC Bank USA', group: 'banks', lineFor: 'Personal banking, from outside the US and Canada', number: '+17168417212', tollFree: false, abroad: true, hours: 'Every day, 7 a.m. to 9 p.m. Eastern', source: 'https://www.us.hsbc.com/customer-service/contact-us/' },
  { name: 'Western Union', group: 'payments', lineFor: 'Online money transfers', number: '+17209459350', tollFree: false, abroad: false, hours: null, source: 'https://www.westernunion.com/us/en/contact-us.html' },
  { name: 'Cash App', group: 'payments', lineFor: 'Account support', number: '+18009691940', tollFree: true, abroad: false, hours: 'Every day, 8 a.m. to 9:30 p.m. Eastern', source: 'https://cash.app/help/us/en-us/3127-contact-cash-app-support' },
  { name: 'Coinbase', group: 'payments', lineFor: 'Account support', number: '+18446131499', tollFree: true, abroad: false, hours: '24 hours a day', source: 'https://help.coinbase.com/coinbase/managing-my-account/other/coinbase-support' },
  { name: 'Xoom', group: 'payments', lineFor: 'Money transfers', number: '+14153954225', tollFree: false, abroad: false, hours: '9 a.m. to midnight Eastern, every day', source: 'https://help.xoom.com/s/contactsupport?language=en_US' },
  { name: 'WorldRemit', group: 'payments', lineFor: 'Money transfers', number: '+12065800383', tollFree: false, abroad: false, hours: null, source: 'https://www.worldremit.com/en/contact-us' },
  { name: 'IRS', group: 'government', lineFor: 'Tax questions for people living outside the US', number: '+12679411000', tollFree: false, abroad: true, hours: 'Monday to Friday, 6 a.m. to 11 p.m. Eastern', source: 'https://www.irs.gov/help/contact-my-local-office-internationally' },
  { name: 'Social Security Administration', group: 'government', lineFor: 'Social Security for people living outside the US', number: '+18555226936', tollFree: true, abroad: true, hours: '7 a.m. to 5 p.m. Eastern', source: 'https://www.ssa.gov/foreign/' },
  { name: 'Social Security Administration', group: 'government', lineFor: 'Social Security, national line', number: '+18007721213', tollFree: true, abroad: false, hours: null, source: 'https://www.usa.gov/agencies/social-security-administration' },
  { name: 'USCIS Contact Center', group: 'government', lineFor: 'Immigration cases, from outside the US', number: '+12126203418', tollFree: false, abroad: true, hours: 'Monday to Friday, 8 a.m. to 8 p.m. Eastern', source: 'https://www.uscis.gov/contactcenter' },
  { name: 'National Passport Information Center', group: 'government', lineFor: 'US passport questions and application status', number: '+18774872778', tollFree: true, abroad: false, hours: 'Monday to Friday, 8 a.m. to 10 p.m. Eastern', source: 'https://www.state.gov/contact' },
  { name: 'U.S. Customs and Border Protection', group: 'government', lineFor: 'Travel, entry and I-94 questions', number: '+12023258000', tollFree: false, abroad: false, hours: null, source: 'https://www.usa.gov/agencies/u-s-customs-and-border-protection' },
  { name: 'SEVP Response Center', group: 'government', lineFor: 'Student visa (SEVIS) questions for F and M students', number: '+17036033400', tollFree: false, abroad: false, hours: 'Weekdays, 8 a.m. to 6 p.m. Eastern', source: 'https://www.ice.gov/sevis/contact' },
  { name: 'Federal Student Aid Information Center', group: 'government', lineFor: 'Federal student loans and aid', number: '+18004333243', tollFree: true, abroad: false, hours: null, source: 'https://www.usa.gov/agencies/federal-student-aid-information-center' },
  { name: 'Veterans Affairs GI Bill hotline', group: 'government', lineFor: 'GI Bill education benefits, from outside the US', number: '+19187815678', tollFree: false, abroad: true, hours: 'Monday to Friday, 8 a.m. to 7 p.m. Eastern', source: 'https://www.va.gov/contact-us/' },
  { name: 'Canada Revenue Agency', group: 'government', lineFor: 'Personal taxes and benefits, from outside Canada and the US', number: '+16139408495', tollFree: false, abroad: true, hours: 'Monday to Friday, 8 a.m. to 8 p.m. Eastern', source: 'https://www.canada.ca/en/revenue-agency/corporate/contact-information.html' },
  { name: 'Service Canada (Canada Pension Plan)', group: 'government', lineFor: 'Canada Pension Plan, from outside Canada and the US', number: '+16139571954', tollFree: false, abroad: true, hours: 'Monday to Friday, 8:30 a.m. to 4:30 p.m. Eastern', source: 'https://www.canada.ca/en/employment-social-development/corporate/contact/cpp.html' },
  { name: 'Canada Passport Program', group: 'government', lineFor: 'Canadian passport questions', number: '+18199978338', tollFree: false, abroad: false, hours: 'Monday to Friday, 8:30 a.m. to 5 p.m.', source: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/contact-passport-program.html' },
  { name: 'Delta Air Lines', group: 'airlines', lineFor: 'Reservations', number: '+18002211212', tollFree: true, abroad: false, hours: null, source: 'https://www.delta.com/us/en/need-help/overview' },
  { name: 'United Airlines', group: 'airlines', lineFor: 'Reservations', number: '+18008648331', tollFree: true, abroad: false, hours: '24 hours a day', source: 'https://www.united.com/en/us/fly/help/contact-reservations.html' },
  { name: 'American Airlines', group: 'airlines', lineFor: 'Reservations and ticket changes', number: '+18004337300', tollFree: true, abroad: false, hours: '24 hours a day', source: 'https://www.aa.com/web/i18n/customer-service/contact-american/reservations-and-ticket-changes.html' },
  { name: 'Air Canada', group: 'airlines', lineFor: 'Flights and reservations', number: '+15143933333', tollFree: false, abroad: false, hours: null, source: 'https://www.aircanada.com/ca/en/aco/home/fly/customer-support.html' },
  { name: 'JetBlue', group: 'airlines', lineFor: 'Reservations, from countries with no local JetBlue number', number: '+18014492525', tollFree: false, abroad: true, hours: null, source: 'https://www.jetblue.com/safety/fraud-prevention' },
  { name: 'Southwest Airlines', group: 'airlines', lineFor: 'Reservations and general questions', number: '+18004359792', tollFree: true, abroad: false, hours: null, source: 'https://support.southwest.com/helpcenter/article/More-phone-numbers-contact-options' },
  { name: 'Alaska Airlines', group: 'airlines', lineFor: 'Reservations and pre-flight questions', number: '+18002527522', tollFree: true, abroad: false, hours: '24 hours a day', source: 'https://www.alaskaair.com/content/about-us/help-contact/contact-us' },
  { name: 'WestJet', group: 'airlines', lineFor: 'Bookings and general questions', number: '+18889378538', tollFree: true, abroad: false, hours: '24 hours a day', source: 'https://www.westjet.com/en-ca/contact' },
  { name: 'Visa', group: 'banks', lineFor: 'Lost or stolen Visa card, from any country', number: '+13039671096', tollFree: false, abroad: true, hours: null, source: 'https://usa.visa.com/supporting-info/support/call-visa.html' },
  { name: 'Mastercard', group: 'banks', lineFor: 'Lost or stolen card, from outside the US', number: '+16367227111', tollFree: false, abroad: true, hours: null, source: 'https://www.mastercard.com/us/en/personal/get-support.html' },
  { name: 'Apple', group: 'other', lineFor: 'Apple support, US line', number: '+18002752273', tollFree: true, abroad: false, hours: null, source: 'https://support.apple.com/en-us/106932' },
  { name: 'Microsoft', group: 'other', lineFor: 'Microsoft support, US line', number: '+18006427676', tollFree: true, abroad: false, hours: null, source: 'https://support.microsoft.com/en-us/topic/customer-service-phone-numbers-c0389ade-5640-e588-8b0e-28de8afeb3f2' },
  { name: 'FedEx', group: 'other', lineFor: 'Shipping questions', number: '+18004633339', tollFree: true, abroad: false, hours: null, source: 'https://www.fedex.com/en-us/customer-support/call-us.html' },
  { name: 'USPS', group: 'other', lineFor: 'Tracking and missing mail', number: '+18002758777', tollFree: true, abroad: false, hours: 'Monday to Friday 8 a.m. to 8:30 p.m. Eastern; Saturday 8 a.m. to 6 p.m.', source: 'https://www.usps.com/help/contact-us.htm' },
  { name: 'Equifax', group: 'other', lineFor: 'Credit report, freeze and disputes', number: '+18883784329', tollFree: true, abroad: false, hours: 'Monday to Friday 9 a.m. to 9 p.m. Eastern; weekends 9 a.m. to 6 p.m.', source: 'https://www.equifax.com/personal/contact-us/' },
  { name: 'Experian', group: 'other', lineFor: 'Fraud alerts, freezes and identity theft', number: '+18883973742', tollFree: true, abroad: false, hours: null, source: 'https://www.experian.com/help/contact/' },
  { name: 'TransUnion', group: 'other', lineFor: 'Credit report disputes', number: '+18009168800', tollFree: true, abroad: false, hours: 'Monday to Friday 8 a.m. to 10 p.m. Eastern; weekends 8 a.m. to 5 p.m.', source: 'https://www.transunion.com/credit-disputes/dispute-your-credit/mail-or-phone' },
  { name: 'ETS TOEFL', group: 'study', lineFor: 'TOEFL test takers', number: '+16097717100', tollFree: false, abroad: false, hours: '24 hours a day', source: 'https://www.ets.org/contact/testing-programs/toefl/test-takers.html' },
  { name: 'College Board', group: 'study', lineFor: 'SAT, AP and CSS Profile, international callers', number: '+12127138000', tollFree: false, abroad: true, hours: null, source: 'https://about.collegeboard.org/contact-us' },
  { name: 'World Education Services (WES)', group: 'study', lineFor: 'Credential evaluation', number: '+18003616106', tollFree: true, abroad: false, hours: null, source: 'https://www.wes.org/contact-us/' },
  { name: 'ECFMG', group: 'study', lineFor: 'ECFMG certification for medical graduates', number: '+12153865900', tollFree: false, abroad: false, hours: 'Monday to Friday, 7 a.m. to 5 p.m. Eastern', source: 'https://www.ecfmg.org/contact.html' },
  { name: 'NCLEX (Pearson VUE)', group: 'study', lineFor: 'NCLEX nursing exam scheduling', number: '+18664962539', tollFree: true, abroad: false, hours: 'Monday to Friday, 7 a.m. to 7 p.m. Central', source: 'https://www.pearsonvue.com/us/en/nclex/contact.html' },
  { name: 'Verizon', group: 'other', lineFor: 'International services while travelling outside the US', number: '+19085594899', tollFree: false, abroad: true, hours: null, source: 'https://www.verizon.com/plans/international/international-travel/' },
  { name: 'AT&T', group: 'other', lineFor: 'Lost or stolen phone while abroad', number: '+13149256925', tollFree: false, abroad: true, hours: null, source: 'https://www.att.com/international/cell-phone-stolen-abroad/' },
  { name: 'CommBank', group: 'banks', lineFor: 'Personal banking in Australia, from overseas', number: '+61299993283', tollFree: false, abroad: true, hours: '24 hours a day', source: 'https://www.commbank.com.au/support/contact-us.html' },
  { name: 'Westpac', group: 'banks', lineFor: 'Banking in Australia, from overseas', number: '+61291557700', tollFree: false, abroad: true, hours: null, source: 'https://www.westpac.com.au/contact-us/' },
  { name: 'ANZ Australia', group: 'banks', lineFor: 'General enquiries, from overseas', number: '+61396839999', tollFree: false, abroad: true, hours: null, source: 'https://www.anz.com.au/support/contact-us/' },
  { name: 'St.George Bank', group: 'banks', lineFor: 'Personal banking in Australia, from overseas', number: '+61291557870', tollFree: false, abroad: true, hours: 'Monday to Friday 8 a.m. to 8 p.m.; Saturday 9 a.m. to 6 p.m.', source: 'https://www.stgeorge.com.au/contact-us' },
  { name: 'ING Australia', group: 'banks', lineFor: 'General enquiries, for customers overseas', number: '+61272421974', tollFree: false, abroad: true, hours: 'Monday to Friday 8 a.m. to 8 p.m.; weekends 9 a.m. to 5 p.m. Sydney time', source: 'https://www.ing.com.au/contact-us.html' },
  { name: 'Bendigo Bank', group: 'banks', lineFor: 'General enquiries, from overseas', number: '+61354450666', tollFree: false, abroad: true, hours: 'Monday to Friday 8 a.m. to 9 p.m.; weekends 9 a.m. to 8 p.m. Melbourne time', source: 'https://www.bendigobank.com.au/contact-us/' },
  { name: 'Australian Department of Home Affairs', group: 'government', lineFor: 'Visas and citizenship, from outside Australia', number: '+61261960196', tollFree: false, abroad: true, hours: null, source: 'https://immi.homeaffairs.gov.au/help-support/contact-us/telephone' },
  { name: 'Virgin Australia', group: 'airlines', lineFor: 'Bookings, from countries with no local number', number: '+61732952296', tollFree: false, abroad: true, hours: null, source: 'https://www.virginaustralia.com/au/en/help/contact-us/' },
  { name: 'VETASSESS', group: 'study', lineFor: 'Skills assessment for Australian visas, from overseas', number: '+61396554801', tollFree: false, abroad: true, hours: 'Monday to Friday, 9 a.m. to 5 p.m. Melbourne time', source: 'https://www.vetassess.com.au/contact-us' },
  { name: 'ANZ New Zealand', group: 'banks', lineFor: 'Accounts, cards and loans, from overseas', number: '+6444703142', tollFree: false, abroad: true, hours: 'Monday to Friday 8 a.m. to 8 p.m.; weekends 8 a.m. to 6 p.m.', source: 'https://www.anz.co.nz/contact-us/' },
  { name: 'ANZ New Zealand', group: 'banks', lineFor: 'Opening an account before moving to New Zealand', number: '+6496345940', tollFree: false, abroad: true, hours: 'Every day, 8 a.m. to 5:30 p.m.', source: 'https://www.anz.co.nz/contact-us/' },
  { name: 'Work and Income New Zealand', group: 'government', lineFor: 'Benefits and NZ Superannuation, from overseas', number: '+6449781180', tollFree: false, abroad: true, hours: 'Monday to Friday 7 a.m. to 6 p.m.; Saturday 8 a.m. to 1 p.m.', source: 'https://www.workandincome.govt.nz/about-work-and-income/contact-us/phone-numbers.html' },
  { name: 'NZQA', group: 'study', lineFor: 'New Zealand qualifications, from overseas', number: '+6444633000', tollFree: false, abroad: true, hours: 'Weekdays 8 a.m. to 5 p.m.; Wednesday from 9 a.m.', source: 'https://www2.nzqa.govt.nz/about-us/contact-us/' },
  { name: 'Deutsche Bank', group: 'banks', lineFor: 'Online banking and blocking a debit card, in German', number: '+496991010000', tollFree: false, abroad: false, hours: '24 hours a day', source: 'https://www.deutsche-bank.de/pk/service-und-kontakt/services.html' },
  { name: 'Sperr-Notruf', group: 'banks', lineFor: 'Blocking a lost German bank card or SIM, from abroad', number: '+493040504050', tollFree: false, abroad: true, hours: null, source: 'https://www.sperr-notruf.de/' },
  { name: 'German Federal Foreign Office', group: 'government', lineFor: 'Visa and travel questions', number: '+493050002000', tollFree: false, abroad: false, hours: 'Monday to Friday, 8 a.m. to noon and 1 to 3 p.m. Berlin time', source: 'https://www.auswaertiges-amt.de/en/visa-service/buergerservice' },
  { name: 'uni-assist', group: 'study', lineFor: 'Applications to German universities', number: '+4930201646001', tollFree: false, abroad: false, hours: 'Monday to Friday, 10 a.m. to 1 p.m. Berlin time', source: 'https://www.uni-assist.de/en/contact/' },
];

const NUMBERS = new Set(LISTED.map((line) => line.number));

/** True for a number in the directory. */
export const isListed = (number: string): boolean => NUMBERS.has(number);
