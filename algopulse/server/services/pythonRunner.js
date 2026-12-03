const { spawn } = require('child_process');
const path = require('path');

const TRACER_DIR = path.resolve(__dirname, '../../tracer');

/**
 * Run a Python tracer script with JSON stdin and return parsed JSON output.
 * @param {string} scriptName
 * @param {object} payload
 * @param {number} timeoutMs
 * @returns {Promise<any>}
 */
function runPythonScript(scriptName, payload, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(TRACER_DIR, scriptName);
    const child = spawn('python3', [scriptPath], {
      cwd: TRACER_DIR,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let finished = false;

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        child.kill('SIGKILL');
        reject(new Error(`Python execution timed out after ${timeoutMs}ms`));
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        reject(err);
      }
    });

    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);

      if (code !== 0 && !stdout.trim()) {
        return reject(new Error(stderr.trim() || `Python exited with code ${code}`));
      }

      try {
        const parsed = JSON.parse(stdout.trim());
        resolve(parsed);
      } catch (parseErr) {
        reject(new Error(`Failed to parse Python output: ${parseErr.message} | stderr: ${stderr}`));
      }
    });

    child.stdin.write(JSON.stringify(payload || {}));
    child.stdin.end();
  });
}

module.exports = { runPythonScript };
