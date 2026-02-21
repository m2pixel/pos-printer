const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Helper to wait
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Set environment variables to disable code signing completely
process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
delete process.env.WIN_CSC_LINK;
delete process.env.CSC_LINK;
delete process.env.CSC_KEY_PASSWORD;
delete process.env.CSC_NAME;

// Clean release directory before building (async)
async function cleanReleaseDir() {
  const releaseDir = path.join(__dirname, 'release', 'win-unpacked');
  console.log('Cleaning release directory...');
  try {
    if (fs.existsSync(releaseDir)) {
      // Try to remove the directory
      fs.rmSync(releaseDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 1000 });
      console.log('✅ Release directory cleaned');
    }
  } catch (error) {
    console.warn('⚠️  Could not clean release directory (app might be running):', error.message);
    console.log('   Attempting to close Restaurant Printer app...');
    try {
      // Try to kill the process
      execSync('taskkill /F /IM "Restaurant Printer.exe" 2>nul || exit 0', { shell: true });
      // Wait a bit for files to be released
      await sleep(2000);
      try {
        fs.rmSync(releaseDir, { recursive: true, force: true });
        console.log('✅ Release directory cleaned after closing app');
      } catch (err) {
        console.error('❌ Could not clean release directory. Please close Restaurant Printer manually and try again.');
        process.exit(1);
      }
    } catch (killError) {
      console.error('❌ Could not close app. Please close Restaurant Printer manually and try again.');
      process.exit(1);
    }
  }
}

// Main build function
async function build() {
  // Clean release directory
  await cleanReleaseDir();

  // Build renderer first
  console.log('\nBuilding renderer...');
  try {
    execSync('npm run build:renderer', {
      stdio: 'inherit',
      env: process.env,
      shell: true,
      cwd: __dirname,
    });
  } catch (error) {
    console.error('Renderer build failed:', error);
    process.exit(1);
  }

  // Run electron-builder with YAML config using 'dir' target (no signing required)
  console.log('\nPackaging app...');
  try {
    // 'dir' target creates unpacked directory - no signing required
    execSync('electron-builder --win --config electron-builder.yml', {
      stdio: 'inherit',
      env: process.env,
      shell: true,
      cwd: __dirname,
    });
    console.log('\n✅ Build completed! App is in: release/win-unpacked/');
    console.log('   You can run: release/win-unpacked/Restaurant Printer.exe');
  } catch (error) {
    console.error('Build failed:', error);
    process.exit(1);
  }
}

// Run build
build().catch((error) => {
  console.error('Build process failed:', error);
  process.exit(1);
});
