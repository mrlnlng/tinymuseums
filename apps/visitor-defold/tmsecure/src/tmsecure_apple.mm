#if defined(DM_PLATFORM_IOS) || defined(DM_PLATFORM_OSX)
#import <Foundation/Foundation.h>
#import <Security/Security.h>
#if defined(DM_PLATFORM_IOS)
#import <UIKit/UIKit.h>
#import <AVFoundation/AVFoundation.h>
#endif
#include "tmsecure_private.h"

// Generic passwords under this app's own service name, readable after the first unlock on this device only
// (never synced to iCloud or restored to another device).
static NSString* const SERVICE = @"com.inspiratiq.tinymuseums.tmsecure";

static NSMutableDictionary* Query(const char* key)
{
    return [@{ (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
               (__bridge id)kSecAttrService: SERVICE,
               (__bridge id)kSecAttrAccount: [NSString stringWithUTF8String:key] } mutableCopy];
}

namespace tmsecure
{
    bool Supported() { return true; }

    bool Set(const char* key, const char* value, uint32_t len)
    {
        @autoreleasepool {
            NSMutableDictionary* q = Query(key);
            SecItemDelete((__bridge CFDictionaryRef)q);
            q[(__bridge id)kSecValueData] = [NSData dataWithBytes:value length:len];
            q[(__bridge id)kSecAttrAccessible] = (__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly;
            return SecItemAdd((__bridge CFDictionaryRef)q, NULL) == errSecSuccess;
        }
    }

    bool Get(const char* key, std::string& out)
    {
        @autoreleasepool {
            NSMutableDictionary* q = Query(key);
            q[(__bridge id)kSecReturnData] = @YES;
            q[(__bridge id)kSecMatchLimit] = (__bridge id)kSecMatchLimitOne;
            CFTypeRef result = NULL;
            if (SecItemCopyMatching((__bridge CFDictionaryRef)q, &result) != errSecSuccess || !result) return false;
            NSData* data = (__bridge_transfer NSData*)result;
            out.assign((const char*)data.bytes, data.length);
            return true;
        }
    }

    bool Remove(const char* key)
    {
        @autoreleasepool {
            OSStatus s = SecItemDelete((__bridge CFDictionaryRef)Query(key));
            return s == errSecSuccess || s == errSecItemNotFound;
        }
    }

    // Defold opens the iPhone's sound in the Ambient category, which the ring/silent switch mutes: a phone left
    // on silent hears nothing. Playback is the category a game or music app uses, so the switch is ignored.
    void PlaybackSession()
    {
#if defined(DM_PLATFORM_IOS)
        NSError* err = nil;
        AVAudioSession* s = [AVAudioSession sharedInstance];
        // Defold's own device open and every app activation put Ambient back, so this runs repeatedly.
        // Touch the session only when it was reset: activating it every second logs a main-thread fault and stalls.
        if (![s.category isEqualToString:AVAudioSessionCategoryPlayback]) {
            [s setCategory:AVAudioSessionCategoryPlayback error:&err];
            [s setActive:YES error:&err];
        }
#endif
    }

    bool Paste(std::string& out)
    {
#if defined(DM_PLATFORM_IOS)
        @autoreleasepool {
            NSString* s = [UIPasteboard generalPasteboard].string;
            if (s == nil || s.length == 0) return false;
            const char* utf8 = [s UTF8String];
            if (!utf8 || !*utf8) return false;
            out.assign(utf8);
            return true;
        }
#else
        return false;
#endif
    }

    bool Random(uint8_t* out, uint32_t len)
    {
        return SecRandomCopyBytes(kSecRandomDefault, len, out) == errSecSuccess;
    }
}
#endif
