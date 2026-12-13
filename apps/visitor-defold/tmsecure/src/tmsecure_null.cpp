#if !defined(DM_PLATFORM_IOS) && !defined(DM_PLATFORM_OSX) && !defined(DM_PLATFORM_ANDROID) && !defined(DM_PLATFORM_WINDOWS)
#include <stdio.h>
#include "tmsecure_private.h"

// No protected store here (Linux, the web): nothing is kept, so a Linux build signs in for one run only,
// and the web player uses the page's cookie.
namespace tmsecure
{
    bool Supported() { return false; }
    bool Set(const char*, const char*, uint32_t) { return false; }
    bool Get(const char*, std::string&) { return false; }
    bool Remove(const char*) { return true; }
    bool Paste(std::string&) { return false; }
    void PlaybackSession() {}

    bool Random(uint8_t* out, uint32_t len)
    {
#if defined(DM_PLATFORM_LINUX)
        FILE* f = fopen("/dev/urandom", "rb");
        if (!f) return false;
        bool ok = fread(out, 1, len, f) == len;
        fclose(f);
        return ok;
#else
        return false;
#endif
    }
}
#endif
