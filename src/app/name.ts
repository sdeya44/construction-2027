/** שם פרויקט נקי מרווחים מיותרים; שם ריק מקבל ברירת מחדל */
export const exportName = (s: string) => s.replace(/\s+/g, ' ').trim() || 'פרויקט חדש';
