#pragma once
#include <stdint.h>
#include <string>

// One platform implementation each (tmsecure_apple.mm, tmsecure_android.cpp, tmsecure_win32.cpp,
// tmsecure_null.cpp). Values are small (a session token), stored per app and per device.
namespace tmsecure
{
    bool Set(const char* key, const char* value, uint32_t len);
    bool Get(const char* key, std::string& out); // false when absent or unreadable
    bool Remove(const char* key);
    bool Random(uint8_t* out, uint32_t len);     // the platform's cryptographic random source
    bool Paste(std::string& out);                // clipboard text; false when empty or unavailable
    void PlaybackSession();                      // iOS: sound plays with the silent switch on; elsewhere nothing
    bool Supported();
}
