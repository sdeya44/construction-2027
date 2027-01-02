/* קובץ ההפעלה ב-Windows. מפעיל את runtime\pythonw.exe בלי חלון שחור, ומעביר לו את הפרויקט שנלחץ */
#include <windows.h>
#include <wchar.h>

static int fail(const wchar_t *t) { MessageBoxW(NULL, t, L"KAYAN 2027", MB_ICONERROR | MB_RIGHT | MB_RTLREADING); return 1; }

int WINAPI wWinMain(HINSTANCE h, HINSTANCE p, PWSTR args, int show) {
  static wchar_t dir[4096], exe[4600], py[4600], cwd[4600], cmd[32768], file[32768]; int n = 0; (void)h; (void)p; (void)args;
  DWORD k = GetModuleFileNameW(NULL, dir, 4096); if (!k || k >= 4096) return fail(L"נתיב ההתקנה ארוך מדי. יש להתקין בתיקייה אחרת.");
  *wcsrchr(dir, L'\\') = 0;
  swprintf(exe, 4600, L"%ls\\runtime\\pythonw.exe", dir); swprintf(py, 4600, L"%ls\\app\\engine\\desktop.py", dir); swprintf(cwd, 4600, L"%ls\\app\\engine", dir);
  if (GetFileAttributesW(exe) == INVALID_FILE_ATTRIBUTES || GetFileAttributesW(py) == INVALID_FILE_ATTRIBUTES) return fail(L"חסרים קבצים של התוכנה. יש להתקין אותה מחדש.");
  LPWSTR *v = CommandLineToArgvW(GetCommandLineW(), &n); file[0] = 0;
  if (v && n > 1) { if (wcslen(v[1]) > 32000) return fail(L"נתיב הקובץ ארוך מדי."); swprintf(file, 32768, L" \"%ls\"", v[1]); }
  if (wcslen(file) + wcslen(exe) + wcslen(py) > 32000) return fail(L"נתיב הקובץ ארוך מדי.");
  swprintf(cmd, 32768, L"\"%ls\" -X utf8 \"%ls\"%ls", exe, py, file);
  SetEnvironmentVariableW(L"PYTHONHOME", NULL); SetEnvironmentVariableW(L"PYTHONPATH", NULL); SetEnvironmentVariableW(L"PYTHONNOUSERSITE", L"1");
  AllowSetForegroundWindow(ASFW_ANY);
  STARTUPINFOW s = { sizeof s }; s.dwFlags = STARTF_USESHOWWINDOW; s.wShowWindow = (WORD)show; PROCESS_INFORMATION q;
  if (!CreateProcessW(exe, cmd, NULL, NULL, FALSE, 0, NULL, cwd, &s, &q)) return fail(L"התוכנה לא הופעלה. ייתכן שתוכנת האבטחה חוסמת אותה.");
  CloseHandle(q.hThread); CloseHandle(q.hProcess); return 0;
}
