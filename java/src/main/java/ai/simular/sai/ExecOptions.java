package ai.simular.sai;

import java.time.Duration;

/** Options for {@code lease.exec()} and {@code lease.run()}. */
public final class ExecOptions {
  Duration timeout;
  boolean verify;
  String intent;

  /** How long the block may run. Default (null) 2 minutes, at most 5. */
  public ExecOptions timeout(Duration timeout) {
    this.timeout = timeout;
    return this;
  }

  /**
   * Check each action that changes something (click, type, key press, navigation, file write) with
   * the step verifier before it runs, and stop the block at an action it refuses: the result's
   * {@code error().kind()} is then {@code blocked} and {@code error().blocked()} says which call and
   * why. Each check is a billed model call. To run one call without a check, pass {@code verify:
   * false} in that call's arguments in the Simulang code, e.g. {@code await page.click({ ref:
   * 'e12', intent: '...', verify: false })}.
   */
  public ExecOptions verify(boolean verify) {
    this.verify = verify;
    return this;
  }

  /**
   * What the block is for, e.g. "Read the title of the top story on Hacker News" (at most 2000
   * characters). With {@code verify}, the verifier judges each action against it, along with the
   * action's own {@code intent}. Ignored without {@code verify}.
   */
  public ExecOptions intent(String intent) {
    this.intent = intent;
    return this;
  }
}
