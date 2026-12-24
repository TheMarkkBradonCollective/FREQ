import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Release signing never lives in the repo. Provide it with android/keystore.properties
// (git-ignored) or the FREQ_ANDROID_* environment variables in CI.
val keystorePropsFile = rootProject.file("keystore.properties")
val keystoreProps = Properties().apply {
    if (keystorePropsFile.exists()) {
        keystorePropsFile.inputStream().use { load(it) }
    }
}

fun signingValue(key: String, envName: String): String? =
    (keystoreProps.getProperty(key) ?: System.getenv(envName))?.trim()?.takeIf { it.isNotEmpty() }

val signingStoreFile = signingValue("storeFile", "FREQ_ANDROID_KEYSTORE_PATH")
    ?.let { rootProject.file(it) }
    ?.takeIf { it.exists() }
val signingStorePassword = signingValue("storePassword", "FREQ_ANDROID_KEYSTORE_PASSWORD")
val signingKeyAlias = signingValue("keyAlias", "FREQ_ANDROID_KEY_ALIAS")
val signingKeyPassword = signingValue("keyPassword", "FREQ_ANDROID_KEY_PASSWORD")
val hasReleaseSigning =
    signingStoreFile != null &&
        signingStorePassword != null &&
        signingKeyAlias != null &&
        signingKeyPassword != null

// The FREQ API origin baked into the bundled listener UI (the same deployment the
// website uses). Empty builds have no cloud catalog but still play Studio WiFi.
val freqApiBase: String = (
    providers.gradleProperty("freqApiBase").orNull
        ?: System.getenv("VITE_FREQ_API_BASE")
        ?: System.getenv("FREQ_API_BASE")
        ?: ""
    ).trim().trimEnd('/')

android {
    namespace = "com.tmbcworks.freq.listener"
    compileSdk = 35

    // WebViewAssetLoader cannot serve compressed assets from the APK (ERR_NETWORK on load).
    androidResources {
        noCompress += listOf("html", "htm", "js", "mjs", "css", "json", "woff", "woff2", "ttf", "otf", "svg", "map")
    }

    defaultConfig {
        applicationId = "com.tmbcworks.freq.listener"
        minSdk = 29
        targetSdk = 35
        versionCode = 37
        versionName = "1.4.20"

        buildConfigField("String", "FREQ_API_BASE", "\"${freqApiBase.replace("\\", "\\\\").replace("\"", "\\\"")}\"")
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = signingStoreFile
                storePassword = signingStorePassword
                keyAlias = signingKeyAlias
                keyPassword = signingKeyPassword
                enableV1Signing = true
                enableV2Signing = true
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Without secrets Gradle still produces app-release-unsigned.apk so local
            // inspection works; CI fails the build unless the APK is signed.
            signingConfig = if (hasReleaseSigning) signingConfigs.getByName("release") else null
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")

    // Native background audio, media session, notification transport controls and
    // the media browser Android Auto reads. Single source of truth for playback.
    implementation("androidx.media3:media3-exoplayer:1.4.1")
    implementation("androidx.media3:media3-session:1.4.1")

    testImplementation("junit:junit:4.13.2")
}

// Build the listener-only web bundle (no Studio desk, no host wording) before tests and packaging.
// Android release workflow syncs web assets first, then this task replaces them with the APK build.
val buildListenerWeb by tasks.registering(Exec::class) {
    group = "build"
    description = "Build the listener-only web bundle for the Android APK"
    workingDir = rootProject.projectDir.parentFile
    commandLine("node", "android/listener-web/build-listener.mjs")
    environment("FREQ_LISTENER_OUT", file("src/main/assets/freq-web").absolutePath)
}

// Make both unit tests and any build (preBuild) use the listener-only bundle.
tasks.named("preBuild") { dependsOn(buildListenerWeb) }
tasks.withType<org.gradle.api.tasks.testing.Test>().configureEach { dependsOn(buildListenerWeb) }

