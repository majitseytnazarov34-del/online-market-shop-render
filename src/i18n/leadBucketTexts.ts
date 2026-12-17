/** Orders (lidlar): active / archived / test buckets and their actions. */
const uz = {
  bucketActive: 'Faol',
  bucketArchived: 'Arxiv',
  bucketTest: 'Test',
  bucketHint: 'Arxiv va test buyurtmalar bazada saqlanadi, lekin Boshqaruv paneli statistikasiga qo‘shilmaydi.',
  archive: 'Arxivlash',
  unarchive: 'Arxivdan chiqarish',
  markTest: 'O‘chirish (Test)',
  unmarkTest: 'Testdan qaytarish',
  archived: 'Buyurtma arxivlandi.',
  unarchived: 'Buyurtma arxivdan chiqarildi.',
  markedTest: 'Buyurtma test deb belgilandi va statistikadan chiqarildi.',
  unmarkedTest: 'Buyurtma faol ro‘yxatga qaytarildi.',
  actionError: 'Amalni bajarib bo‘lmadi.',
  badgeArchived: 'Arxivda',
  badgeTest: 'Test',
};
export type LeadBucketTexts = typeof uz;
const ru: LeadBucketTexts = {
  ...uz,
  bucketActive: 'Активные',
  bucketArchived: 'Архив',
  bucketTest: 'Тест',
  bucketHint: 'Архивные и тестовые заказы хранятся в базе, но не входят в статистику панели управления.',
  archive: 'В архив',
  unarchive: 'Вернуть из архива',
  markTest: 'Удалить (тест)',
  unmarkTest: 'Вернуть из теста',
  archived: 'Заказ перенесён в архив.',
  unarchived: 'Заказ возвращён из архива.',
  markedTest: 'Заказ помечен как тестовый и исключён из статистики.',
  unmarkedTest: 'Заказ возвращён в активный список.',
  actionError: 'Не удалось выполнить действие.',
  badgeArchived: 'В архиве',
  badgeTest: 'Тест',
};
const en: LeadBucketTexts = {
  ...uz,
  bucketActive: 'Active',
  bucketArchived: 'Archive',
  bucketTest: 'Test',
  bucketHint: 'Archived and test orders stay in the database but are excluded from the dashboard statistics.',
  archive: 'Archive',
  unarchive: 'Unarchive',
  markTest: 'Delete (test)',
  unmarkTest: 'Restore from test',
  archived: 'Order archived.',
  unarchived: 'Order restored from the archive.',
  markedTest: 'Order marked as test and excluded from statistics.',
  unmarkedTest: 'Order moved back to the active list.',
  actionError: 'Action failed.',
  badgeArchived: 'Archived',
  badgeTest: 'Test',
};
export function getLeadBucketTexts(language: string): LeadBucketTexts {
  return language === 'ru' ? ru : language === 'en' ? en : uz;
}
