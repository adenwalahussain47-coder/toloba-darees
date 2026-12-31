# TOLOBA — Native Android Project (Kotlin + Jetpack Compose + Material 3)

## Connected Firebase Project
- **Project ID**: `active-choir-d4flp`
- **Firestore Database ID**: `ai-studio-toloba-eb6411e0-5943-4cef-98a5-97d644048ef0`
- **Storage Bucket**: `active-choir-d4flp.firebasestorage.app`
- **Package Name**: `org.toloba.jamman`

## Build APK & Run in Emulator (Android Studio)
1. In the Firebase Console for project `active-choir-d4flp`, register Android app `org.toloba.jamman` with your debug SHA-1 fingerprint (`./gradlew signingReport`).
2. Download `google-services.json` and place it at `android/app/google-services.json`.
3. Open the `android/` folder in **Android Studio Ladybug or newer** (JDK 17).
4. Sync Gradle and select an Android Emulator (API 26+).
5. Click **Run** to install on the emulator, or build a testable APK via:
   ```bash
   ./gradlew assembleDebug
   ```
   Output APK: `android/app/build/outputs/apk/debug/app-debug.apk`

## Deploy Backend Services
From the repository root:
```bash
firebase deploy --only firestore:rules,storage,functions
```
Optional Cloud Functions secrets (required for live WhatsApp Business Cloud API delivery; otherwise the app uses the verified `wa.me` click-to-chat fallback):
- `WHATSAPP_BUSINESS_TOKEN`
- `WHATSAPP_PHONE_NUMBER_ID`
- `CONFIRMATION_BASE_URL`
