// Lua module `tmsecure`: the installed app's session token in the platform's protected store (iOS and macOS
// Keychain, Android Keystore, Windows Credential Manager), and cryptographic random bytes for PKCE.
#define EXTENSION_NAME TmSecure
#define LIB_NAME "TmSecure"
#define MODULE_NAME "tmsecure"

#include <dmsdk/sdk.h>
#include "tmsecure_private.h"

static const uint32_t MAX_VALUE = 16 * 1024;
static const uint32_t MAX_RANDOM = 1024;
static const size_t MAX_PASTE = 4096;

static const char* Key(lua_State* L)
{
    size_t len = 0;
    const char* key = luaL_checklstring(L, 1, &len);
    if (len == 0 || len > 128) luaL_error(L, "tmsecure: key must be 1-128 characters");
    return key;
}

// tmsecure.set(key, value) -> true on success
static int Set(lua_State* L)
{
    const char* key = Key(L);
    size_t len = 0;
    const char* value = luaL_checklstring(L, 2, &len);
    if (len > MAX_VALUE) return luaL_error(L, "tmsecure: value too long");
    lua_pushboolean(L, tmsecure::Set(key, value, (uint32_t)len));
    return 1;
}

// tmsecure.get(key) -> string, or nil when absent
static int Get(lua_State* L)
{
    std::string out;
    if (tmsecure::Get(Key(L), out)) lua_pushlstring(L, out.data(), out.size());
    else lua_pushnil(L);
    return 1;
}

// tmsecure.remove(key) -> true when nothing is stored under key afterwards
static int Remove(lua_State* L)
{
    lua_pushboolean(L, tmsecure::Remove(Key(L)));
    return 1;
}

// tmsecure.random(n) -> n cryptographically random bytes, or nil if the platform source failed
static int Random(lua_State* L)
{
    lua_Integer n = luaL_checkinteger(L, 1);
    if (n < 1 || n > (lua_Integer)MAX_RANDOM) return luaL_error(L, "tmsecure: random takes 1-%d bytes", MAX_RANDOM);
    uint8_t buf[MAX_RANDOM];
    if (tmsecure::Random(buf, (uint32_t)n)) lua_pushlstring(L, (const char*)buf, (size_t)n);
    else lua_pushnil(L);
    return 1;
}

// tmsecure.paste() -> clipboard text (at most MAX_PASTE bytes, never cut inside a UTF-8 character), or nil
static int Paste(lua_State* L)
{
    std::string out;
    if (tmsecure::Paste(out) && !out.empty())
    {
        size_t n = out.size();
        if (n > MAX_PASTE)
        {
            n = MAX_PASTE;
            while (n > 0 && (((unsigned char)out[n]) & 0xC0) == 0x80) n--; // out[n] is a continuation byte: step back to a lead byte
        }
        if (n > 0)
        {
            lua_pushlstring(L, out.data(), n);
            return 1;
        }
    }
    lua_pushnil(L);
    return 1;
}

// tmsecure.supported() -> false where nothing is protected (other platforms): store nothing there
static int Supported(lua_State* L)
{
    lua_pushboolean(L, tmsecure::Supported());
    return 1;
}

static const luaL_reg Module_methods[] = {
    {"set", Set}, {"get", Get}, {"remove", Remove}, {"random", Random}, {"paste", Paste}, {"supported", Supported}, {0, 0}
};

static dmExtension::Result Initialize(dmExtension::Params* params)
{
    lua_State* L = params->m_L;
    int top = lua_gettop(L);
    tmsecure::PlaybackSession();
    luaL_register(L, MODULE_NAME, Module_methods);
    lua_pop(L, 1);
    assert(top == lua_gettop(L));
    return dmExtension::RESULT_OK;
}

// Defold re-sets the iOS audio category when its sound device opens and on app activation, after Initialize.
// Re-check about once a second; PlaybackSession does nothing when the category is already right.
static dmExtension::Result Update(dmExtension::Params* params)
{
    static int frames = 0;
    if (++frames >= 60) { frames = 0; tmsecure::PlaybackSession(); }
    return dmExtension::RESULT_OK;
}

static void OnEvent(dmExtension::Params* params, const dmExtension::Event* event)
{
    tmsecure::PlaybackSession();
}

static dmExtension::Result Finalize(dmExtension::Params* params) { return dmExtension::RESULT_OK; }

DM_DECLARE_EXTENSION(EXTENSION_NAME, LIB_NAME, 0, 0, Initialize, Update, OnEvent, Finalize)
