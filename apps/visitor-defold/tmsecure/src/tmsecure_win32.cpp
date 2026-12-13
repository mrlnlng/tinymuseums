#if defined(DM_PLATFORM_WINDOWS)
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <wincred.h>
#include <bcrypt.h>
#include "tmsecure_private.h"

// Generic credentials in the signed-in Windows user's Credential Manager, kept on this machine only.
static std::wstring Target(const char* key)
{
    std::string t = std::string("com.inspiratiq.tinymuseums/") + key;
    int n = MultiByteToWideChar(CP_UTF8, 0, t.c_str(), -1, NULL, 0);
    std::wstring w(n > 0 ? n - 1 : 0, L'\0');
    if (n > 1) MultiByteToWideChar(CP_UTF8, 0, t.c_str(), -1, &w[0], n);
    return w;
}

namespace tmsecure
{
    bool Supported() { return true; }
    bool Paste(std::string&) { return false; }
    void PlaybackSession() {}

    bool Set(const char* key, const char* value, uint32_t len)
    {
        std::wstring target = Target(key);
        CREDENTIALW cred = {};
        cred.Type = CRED_TYPE_GENERIC;
        cred.TargetName = &target[0];
        cred.CredentialBlobSize = len;
        cred.CredentialBlob = (LPBYTE)value;
        cred.Persist = CRED_PERSIST_LOCAL_MACHINE;
        return CredWriteW(&cred, 0) == TRUE;
    }

    bool Get(const char* key, std::string& out)
    {
        PCREDENTIALW cred = NULL;
        if (!CredReadW(Target(key).c_str(), CRED_TYPE_GENERIC, 0, &cred)) return false;
        out.assign((const char*)cred->CredentialBlob, cred->CredentialBlobSize);
        CredFree(cred);
        return true;
    }

    bool Remove(const char* key)
    {
        return CredDeleteW(Target(key).c_str(), CRED_TYPE_GENERIC, 0) == TRUE || GetLastError() == ERROR_NOT_FOUND;
    }

    bool Random(uint8_t* out, uint32_t len)
    {
        return BCryptGenRandom(NULL, out, len, BCRYPT_USE_SYSTEM_PREFERRED_RNG) == 0;
    }
}
#endif
