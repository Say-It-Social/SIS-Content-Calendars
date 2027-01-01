/**
 * Bank holidays for Ahmedabad (Gujarat), from the Reserve Bank of India's holiday list for its Ahmedabad
 * office (holidays under the Negotiable Instruments Act), read on 1 Jan 2027. Banks also close on the second
 * and fourth Saturdays and on 1 April for closing their accounts; those are left out here. Eid and Muharram
 * depend on the moon, so RBI may move them by a day: check its list nearer the time.
 * To add a year, add its list to BANK_HOLIDAYS.
 */
export const BANK_HOLIDAYS: Record<number, { date: string; name: string }[]> = {
  2027: [
    { date: '2027-01-14', name: 'Makar Sankranti (Uttarayan)' },
    { date: '2027-01-26', name: 'Republic Day' },
    { date: '2027-03-06', name: 'Maha Shivratri' },
    { date: '2027-03-10', name: 'Ramzan Eid (Eid-ul-Fitr)' },
    { date: '2027-03-23', name: 'Dhuleti' },
    { date: '2027-03-26', name: 'Good Friday' },
    { date: '2027-04-14', name: 'Dr. Babasaheb Ambedkar Jayanti' },
    { date: '2027-04-15', name: 'Ram Navami' },
    { date: '2027-04-19', name: 'Mahavir Jayanti' },
    { date: '2027-05-08', name: 'Parshuram Jayanti' },
    { date: '2027-05-17', name: 'Bakri Eid (Eid-ul-Adha)' },
    { date: '2027-06-16', name: 'Muharram' },
    { date: '2027-08-17', name: 'Raksha Bandhan' },
    { date: '2027-08-25', name: 'Janmashtami' },
    { date: '2027-09-04', name: 'Ganesh Chaturthi / Samvatsari' },
    { date: '2027-10-02', name: 'Gandhi Jayanti' },
    { date: '2027-10-09', name: 'Dussehra' },
    { date: '2027-10-29', name: 'Diwali' },
    { date: '2027-10-30', name: 'Gujarati New Year (Vikram Samvat)' },
    { date: '2027-12-25', name: 'Christmas' },
  ],
};
