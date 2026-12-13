#if defined(DM_PLATFORM_ANDROID)
#include <jni.h>
#include <string.h>
#include <dmsdk/sdk.h>
#include "tmsecure_private.h"

// Calls com.inspiratiq.tmsecure.SecureStore (src/java), loaded through the activity's class loader as
// extension-iac does, since FindClass on a native thread sees only the system classes.
namespace
{
    struct Env
    {
        JNIEnv* env;
        Env() : env(0) { dmGraphics::GetNativeAndroidJavaVM()->AttachCurrentThread(&env, NULL); }
        ~Env() { dmGraphics::GetNativeAndroidJavaVM()->DetachCurrentThread(); }
    };

    jclass Store(JNIEnv* env)
    {
        jobject activity = dmGraphics::GetNativeAndroidActivity();
        jclass activity_class = env->FindClass("android/app/NativeActivity");
        jmethodID get_loader = env->GetMethodID(activity_class, "getClassLoader", "()Ljava/lang/ClassLoader;");
        jobject loader = env->CallObjectMethod(activity, get_loader);
        jclass loader_class = env->FindClass("java/lang/ClassLoader");
        jmethodID load = env->GetMethodID(loader_class, "loadClass", "(Ljava/lang/String;)Ljava/lang/Class;");
        jstring name = env->NewStringUTF("com.inspiratiq.tmsecure.SecureStore");
        jclass store = (jclass)env->CallObjectMethod(loader, load, name);
        env->DeleteLocalRef(name);
        return store;
    }

    bool Clear(JNIEnv* env)
    {
        if (!env->ExceptionCheck()) return false;
        env->ExceptionClear();
        return true;
    }
}

namespace tmsecure
{
    bool Supported() { return true; }
    bool Paste(std::string&) { return false; }
    void PlaybackSession() {}

    bool Set(const char* key, const char* value, uint32_t len)
    {
        Env e;
        JNIEnv* env = e.env;
        jclass store = Store(env);
        if (Clear(env) || !store) return false;
        jmethodID m = env->GetStaticMethodID(store, "set", "(Landroid/content/Context;Ljava/lang/String;[B)Z");
        jstring k = env->NewStringUTF(key);
        jbyteArray v = env->NewByteArray(len);
        env->SetByteArrayRegion(v, 0, len, (const jbyte*)value);
        jboolean ok = env->CallStaticBooleanMethod(store, m, dmGraphics::GetNativeAndroidActivity(), k, v);
        bool failed = Clear(env);
        env->DeleteLocalRef(k);
        env->DeleteLocalRef(v);
        return !failed && ok;
    }

    bool Get(const char* key, std::string& out)
    {
        Env e;
        JNIEnv* env = e.env;
        jclass store = Store(env);
        if (Clear(env) || !store) return false;
        jmethodID m = env->GetStaticMethodID(store, "get", "(Landroid/content/Context;Ljava/lang/String;)[B");
        jstring k = env->NewStringUTF(key);
        jbyteArray v = (jbyteArray)env->CallStaticObjectMethod(store, m, dmGraphics::GetNativeAndroidActivity(), k);
        env->DeleteLocalRef(k);
        if (Clear(env) || !v) return false;
        jsize n = env->GetArrayLength(v);
        out.resize(n);
        if (n > 0) env->GetByteArrayRegion(v, 0, n, (jbyte*)&out[0]);
        env->DeleteLocalRef(v);
        return true;
    }

    bool Remove(const char* key)
    {
        Env e;
        JNIEnv* env = e.env;
        jclass store = Store(env);
        if (Clear(env) || !store) return false;
        jmethodID m = env->GetStaticMethodID(store, "remove", "(Landroid/content/Context;Ljava/lang/String;)Z");
        jstring k = env->NewStringUTF(key);
        jboolean ok = env->CallStaticBooleanMethod(store, m, dmGraphics::GetNativeAndroidActivity(), k);
        bool failed = Clear(env);
        env->DeleteLocalRef(k);
        return !failed && ok;
    }

    bool Random(uint8_t* out, uint32_t len)
    {
        Env e;
        JNIEnv* env = e.env;
        jclass store = Store(env);
        if (Clear(env) || !store) return false;
        jmethodID m = env->GetStaticMethodID(store, "random", "(I)[B");
        jbyteArray v = (jbyteArray)env->CallStaticObjectMethod(store, m, (jint)len);
        if (Clear(env) || !v) return false;
        env->GetByteArrayRegion(v, 0, len, (jbyte*)out);
        env->DeleteLocalRef(v);
        return true;
    }
}
#endif
