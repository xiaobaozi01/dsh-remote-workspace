#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <aclapi.h>
#include <shellapi.h>
#include <tlhelp32.h>
#include <wchar.h>

// Restrict the temporary directory before the plugin writes the password.
static int protect_directory(wchar_t *path) {
    HANDLE token;
    if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token)) return 1;

    DWORD size = 0;
    GetTokenInformation(token, TokenUser, NULL, 0, &size);
    TOKEN_USER *user = LocalAlloc(LMEM_FIXED, size);
    BOOL found = user && GetTokenInformation(token, TokenUser, user, size, &size);
    CloseHandle(token);
    if (!found) {
        if (user) LocalFree(user);
        return 1;
    }

    EXPLICIT_ACCESSW access = {0};
    access.grfAccessPermissions = FILE_ALL_ACCESS;
    access.grfAccessMode = SET_ACCESS;
    access.grfInheritance = SUB_CONTAINERS_AND_OBJECTS_INHERIT;
    BuildTrusteeWithSidW(&access.Trustee, user->User.Sid);
    PACL acl = NULL;
    DWORD status = SetEntriesInAclW(1, &access, NULL, &acl);
    if (status == ERROR_SUCCESS) {
        status = SetNamedSecurityInfoW(path, SE_FILE_OBJECT,
            DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
            NULL, NULL, acl, NULL);
        LocalFree(acl);
    }
    LocalFree(user);
    return status != ERROR_SUCCESS;
}

static int write_reply(char *reply, DWORD length) {
    DWORD written = 0;
    BOOL ok = WriteFile(GetStdHandle(STD_OUTPUT_HANDLE), reply, length, &written, NULL);
    SecureZeroMemory(reply, length);
    return !ok || written != length;
}

static DWORD parent_pid(HANDLE processes, DWORD pid) {
    PROCESSENTRY32W entry = { .dwSize = sizeof(entry) };
    if (Process32FirstW(processes, &entry)) {
        do {
            if (entry.th32ProcessID == pid) return entry.th32ParentProcessID;
        } while (Process32NextW(processes, &entry));
    }
    return 0;
}

static BOOL is_terminal_ssh(void) {
    wchar_t value[16];
    DWORD length = GetEnvironmentVariableW(L"DSH_RW_ASKPASS_DSH_PID", value, ARRAYSIZE(value));
    if (!length || length >= ARRAYSIZE(value)) return FALSE;
    const unsigned long dsh = wcstoul(value, NULL, 10);
    if (!dsh) return FALSE;

    // DSH's ConPTY provider creates the main ssh.exe directly. A ProxyJump
    // process inherits the environment but sits below that primary SSH client.
    HANDLE processes = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (processes == INVALID_HANDLE_VALUE) return FALSE;
    DWORD ssh = parent_pid(processes, GetCurrentProcessId());
    BOOL primary = ssh && parent_pid(processes, ssh) == dsh;
    CloseHandle(processes);
    return primary;
}

static int password_reply(void) {
    if (GetFileType(GetStdHandle(STD_OUTPUT_HANDLE)) != FILE_TYPE_PIPE) return 1;
    wchar_t path[32768];
    DWORD length = GetEnvironmentVariableW(L"DSH_RW_ASKPASS_FILE", path, ARRAYSIZE(path));
    if (!length || length >= ARRAYSIZE(path)) return 1;
    HANDLE file = CreateFileW(path, GENERIC_READ | DELETE, FILE_SHARE_DELETE,
        NULL, OPEN_EXISTING, FILE_FLAG_DELETE_ON_CLOSE, NULL);
    if (file == INVALID_HANDLE_VALUE) return 1;

    char password[1024];
    DWORD count = 0;
    BOOL ok = ReadFile(file, password, sizeof(password), &count, NULL);
    CloseHandle(file);
    if (!ok || !count || count == sizeof(password)) {
        SecureZeroMemory(password, sizeof(password));
        return 1;
    }
    return write_reply(password, count);
}

// Other prompts, such as first-time host-key confirmation, use the attached
// terminal. Stdout is the private reply pipe back to OpenSSH.
static int console_reply(const wchar_t *prompt, BOOL echo) {
    HANDLE input = GetStdHandle(STD_INPUT_HANDLE);
    HANDLE error = GetStdHandle(STD_ERROR_HANDLE);
    DWORD mode, count;
    if (!GetConsoleMode(input, &mode)) return 1;
    DWORD line_mode = mode | ENABLE_LINE_INPUT;
    line_mode = echo ? line_mode | ENABLE_ECHO_INPUT : line_mode & ~ENABLE_ECHO_INPUT;
    if (!SetConsoleMode(input, line_mode)) return 1;

    wchar_t reply[1024];
    BOOL ok = WriteConsoleW(error, prompt, (DWORD)wcslen(prompt), &count, NULL) &&
        ReadConsoleW(input, reply, ARRAYSIZE(reply), &count, NULL);
    SetConsoleMode(input, mode);
    if (!echo) WriteConsoleW(error, L"\r\n", 2, &line_mode, NULL);
    while (ok && count > 0 && (reply[count - 1] == L'\r' || reply[count - 1] == L'\n')) count--;
    char bytes[1024];
    int length = ok && count > 0
        ? WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, reply, count, bytes, sizeof(bytes) - 1, NULL, NULL)
        : 0;
    SecureZeroMemory(reply, sizeof(reply));
    if (!length) return 1;
    return write_reply(bytes, length);
}

int main(void) {
    int count;
    wchar_t **argv = CommandLineToArgvW(GetCommandLineW(), &count);
    if (!argv) return 1;
    int result = 1;
    if (count == 3 && wcscmp(argv[1], L"--protect") == 0) {
        result = protect_directory(argv[2]);
    } else if (count == 2) {
        wchar_t expected[1024];
        wchar_t hint[16] = {0};
        if (GetEnvironmentVariableW(L"SSH_ASKPASS_PROMPT", hint, ARRAYSIZE(hint)) >= ARRAYSIZE(hint)) hint[0] = L'\0';
        DWORD length = GetEnvironmentVariableW(L"DSH_RW_ASKPASS_PROMPT", expected, ARRAYSIZE(expected));
        // Win32 OpenSSH can leave the confirm hint set after a host-key prompt.
        // Match the specific target's password prompt before using that hint.
        if (length && length < ARRAYSIZE(expected) && wcscmp(argv[1], expected) == 0 && is_terminal_ssh()) {
            result = password_reply();
        } else if (wcscmp(hint, L"none") != 0) {
            BOOL echo = wcscmp(hint, L"confirm") == 0 &&
                wcsstr(argv[1], L"Are you sure you want to continue connecting") != NULL;
            result = console_reply(argv[1], echo);
        }
    }
    LocalFree(argv);
    return result;
}
