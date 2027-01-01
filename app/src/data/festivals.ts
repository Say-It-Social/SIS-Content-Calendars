/**
 * Festivals and days worth posting for. Festival dates follow the Gujarat 2027 holiday list
 * (Holi 22 and Dhuleti 23 March; other states can differ by a day). Eid, Muharram and Eid-e-Milad depend on the moon.
 * To add a year, add its months to DATES. "*" marks a national or brand day, "!" a Gujarat public holiday,
 * "~" a date that can move by a day with the moon.
 */
export interface Festival { date: string; name: string; kind: 'festival' | 'day'; holiday: boolean; moon: boolean }

const DATES: Record<number, Record<number, [number, string][]>> = {
  2027: {
    1: [[1, "New Year's Day"], [12, '*National Youth Day'], [14, '!Uttarayan'], [15, 'Vasi Uttarayan'], [15, 'Pongal'], [26, '*!Republic Day']],
    2: [[11, 'Vasant Panchami'], [14, "*Valentine's Day"], [19, 'Vishvakarma Jayanti'], [20, 'Ravidas Jayanti'], [28, '*National Science Day']],
    3: [[6, '!Maha Shivratri'], [8, "*Women's Day"], [10, '!~Eid al-Fitr'], [21, 'Navroz'], [22, 'Holi'], [23, '!Dhuleti'], [26, '!Good Friday'], [28, 'Easter']],
    4: [[7, 'Gudi Padwa'], [7, '!Cheti Chand'], [14, '*!Ambedkar Jayanti'], [15, '!Ram Navami'], [19, '!Mahavir Jayanti'], [20, 'Hanuman Jayanti'], [22, '*Earth Day']],
    5: [[1, '*Gujarat Day'], [1, '*Labour Day'], [8, '!Parshuram Jayanti'], [9, 'Akshaya Tritiya'], [9, "*Mother's Day"], [17, '!~Eid al-Adha'], [20, 'Buddha Purnima']],
    6: [[5, '*Environment Day'], [16, '~Muharram'], [20, "*Father's Day"], [21, '*Yoga Day']],
    7: [[1, "*Doctors' Day"], [5, 'Rath Yatra'], [18, 'Guru Purnima']],
    8: [[1, '*Friendship Day'], [15, '*!Independence Day'], [15, '!Parsi New Year'], [15, '!~Eid-e-Milad'], [17, '!Raksha Bandhan'], [19, '*Photography Day'], [25, '!Janmashtami'], [28, 'Paryushan begins']],
    9: [[4, 'Ganesh Chaturthi'], [4, '!Samvatsari'], [5, "*Teachers' Day"], [12, 'Onam'], [14, 'Anant Chaturdashi'], [15, "*Engineers' Day"], [27, '*Tourism Day'], [30, 'Navratri begins']],
    10: [[2, '*!Gandhi Jayanti'], [9, '!Dussehra'], [14, 'Sharad Purnima'], [18, 'Karwa Chauth'], [27, 'Dhanteras'], [28, 'Kali Chaudas'], [29, '!Diwali'], [30, '!Gujarati New Year'], [31, '!Bhai Bij'], [31, '*!Sardar Patel Jayanti']],
    11: [[4, 'Chhath Puja'], [11, 'Tulsi Vivah'], [14, 'Dev Diwali'], [14, '!Guru Nanak Jayanti'], [14, "*Children's Day"]],
    12: [[9, 'Gita Jayanti'], [25, '!Christmas'], [31, "*New Year's Eve"]],
  },
};

const two = (n: number) => String(n).padStart(2, '0');

/** Every festival and day on file, oldest first. */
export const FESTIVALS: Festival[] = Object.entries(DATES).flatMap(([y, months]) =>
  Object.entries(months).flatMap(([m, list]) => list.map(([d, raw]) => {
    const marks = /^[*!~]*/.exec(raw)![0];
    return { date: `${y}-${two(Number(m))}-${two(d)}`, name: raw.slice(marks.length), kind: marks.includes('*') ? 'day' as const : 'festival' as const, holiday: marks.includes('!'), moon: marks.includes('~') };
  }))).sort((a, b) => a.date.localeCompare(b.date));

export const FESTIVAL_YEARS = Object.keys(DATES).map(Number);
export const festivalsOn = (date: string) => FESTIVALS.filter((f) => f.date === date);
