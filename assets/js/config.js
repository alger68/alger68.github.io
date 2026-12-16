export const HUB_CONFIG = Object.freeze({
  examDateISO: '2027-05-15T08:20:00+08:00',
  examLabel: '預定 2027/5/15（六）–5/16（日），實際日期以心測中心公告的簡章為準。',
  hubStorageKey: 'jhsee-hub-v1',
  juniorHighNotesUrl: '', // Populated in Task 6 after Vercel private deploy; when empty, card shows "即將上線（需家庭通行碼）" gracefully
  sites: Object.freeze({
    studyNotes: '/JHSEE-Study-Planner/assets/study-notes/',
    allSubjects: '/JHSEE-All-Subjects/',
    english: '/JHSEE-English-Adventure/',
    englishDownloads: '/JHSEE-English-Adventure/downloads/',
    planner: '/JHSEE-Study-Planner/',
    tools: '/tools/'
  })
});
