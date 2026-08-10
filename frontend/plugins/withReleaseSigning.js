const { withAppBuildGradle } = require("@expo/config-plugins");

// Release builds default to the debug keystore, which every app store
// rejects outright. If frontend/keystore.properties exists (gitignored --
// the real keystore file and its passwords are never committed, see
// frontend/keystore.properties.example), this wires a real release
// signingConfig that reads from it. A checkout without that file keeps
// falling back to the debug key exactly as before, so local/CI builds
// without the secret still work -- only a machine with the real
// keystore.properties produces a store-signable build.
const withReleaseSigning = (config) => {
  return withAppBuildGradle(config, (config) => {
    let contents = config.modResults.contents;

    contents = contents.replace(
      'apply plugin: "com.android.application"',
      'apply plugin: "com.android.application"\n\n' +
        'def keystorePropertiesFile = rootProject.file("../keystore.properties")\n' +
        "def keystoreProperties = new Properties()\n" +
        "if (keystorePropertiesFile.exists()) {\n" +
        "    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))\n" +
        "}",
    );

    contents = contents.replace(
      /(signingConfigs\s*\{\s*debug\s*\{[^}]*\}\s*)(\})/,
      (_match, debugBlock, closingBrace) =>
        `${debugBlock}\n        release {\n` +
        "            if (keystorePropertiesFile.exists()) {\n" +
        '                storeFile rootProject.file("../" + keystoreProperties["storeFile"])\n' +
        '                storePassword keystoreProperties["storePassword"]\n' +
        '                keyAlias keystoreProperties["keyAlias"]\n' +
        '                keyPassword keystoreProperties["keyPassword"]\n' +
        "            } else {\n" +
        "                storeFile file('debug.keystore')\n" +
        "                storePassword 'android'\n" +
        "                keyAlias 'androiddebugkey'\n" +
        "                keyPassword 'android'\n" +
        "            }\n" +
        `        }\n    ${closingBrace}`,
    );

    contents = contents.replace(
      /signingConfig signingConfigs\.debug(\s*\n\s*def enableShrinkResources)/,
      "signingConfig signingConfigs.release$1",
    );

    config.modResults.contents = contents;
    return config;
  });
};

module.exports = withReleaseSigning;
