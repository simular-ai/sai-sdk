package ai.simular.sai;

/**
 * Why a Simulang block failed.
 *
 * @param kind {@code exception}, {@code timeout}, {@code interrupted}, or {@code blocked} (the step
 *     verifier refused an action; only with {@code verify})
 * @param blocked on {@code blocked}: the refused action; the result's screenshot is the screen the
 *     verifier judged, unless the block captured its own
 */
public record ExecError(String kind, String message, String stack, ExecBlocked blocked) {
  public ExecError(String kind, String message, String stack) {
    this(kind, message, stack, null);
  }
}
