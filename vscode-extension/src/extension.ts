import * as vscode from 'vscode';

interface ProofReport {
  generatedAt: string;
  manifest: { entries: unknown[]; objective?: string; agent?: string };
  verification: unknown;
  cost: unknown;
  rollback: unknown;
  integrity: unknown;
}

interface CoreModule {
  buildProof: (cwd?: string) => Promise<ProofReport>;
  renderHtml: (r: ProofReport) => string;
  writeReport: (cwd?: string) => Promise<{ htmlPath: string; mdPath: string; jsonPath: string }>;
}

async function loadCore(): Promise<CoreModule> {
  // The core package is ESM; load it via dynamic import from the CJS extension host.
  const mod = await import('agentproof');
  return mod as unknown as CoreModule;
}

function workspaceRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

class ProofPanel implements vscode.WebviewViewProvider {
  public static readonly viewId = 'agentproof.proof';
  private view?: vscode.WebviewView;

  constructor(private readonly context: vscode.ExtensionContext) {}

  resolveWebviewView(view: vscode.WebviewView) {
    this.view = view;
    view.webview.options = { enableScripts: true };
    view.webview.html = this.loadingHtml();
    view.onDidChangeVisibility(() => { if (view.visible) this.refresh(); });
    view.webview.onDidReceiveMessage((msg) => { if (msg?.type === 'refresh') this.refresh(); });
    this.refresh();
  }

  private loadingHtml(): string {
    return `<!doctype html><html><body style="font-family:sans-serif;color:#888;padding:12px">Loading AgentProof…</body></html>`;
  }

  async refresh() {
    if (!this.view) return;
    const root = workspaceRoot();
    if (!root) {
      this.view.webview.html = `<!doctype html><html><body style="font-family:sans-serif;padding:12px">Open a folder to see the AgentProof.</body></html>`;
      return;
    }
    try {
      const core = await loadCore();
      const report = await core.buildProof(root);
      const html = core.renderHtml(report);
      this.view.webview.html = this.wrapHtml(html, this.view.webview);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.view.webview.html = `<!doctype html><html><body style="font-family:sans-serif;padding:12px;color:#c00">AgentProof error: ${escapeHtml(msg)}</body></html>`;
    }
  }

  private wrapHtml(body: string, webview: vscode.Webview): string {
    const nonce = Math.random().toString(36).slice(2);
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-${nonce}'"></head><body>${body}<script nonce="${nonce}">const vscode=acquireVsCodeApi();document.addEventListener('click',e=>{if(e.target&&e.target.id==='ap-refresh')vscode.postMessage({type:'refresh'});});</script></body></html>`;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function activate(context: vscode.ExtensionContext) {
  const provider = new ProofPanel(context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(ProofPanel.viewId, provider),
    vscode.commands.registerCommand('agentproof.showProof', () => {
      vscode.commands.executeCommand('workbench.view.extension.agentproof');
    }),
    vscode.commands.registerCommand('agentproof.refreshProof', () => provider.refresh())
  );
}

export function deactivate() {}
