package ai.simular.sai;

import java.util.Map;

/**
 * The action the step verifier refused ({@code ExecError.kind()} {@code blocked}). It did not run,
 * nor did anything after it.
 *
 * @param call the refused call, e.g. {@code page.click({"ref":"e12"})}
 * @param intent the call's own {@code intent}, when it had one
 * @param reason why, in one sentence, when the verifier said
 * @param rule the rule it named, e.g. {@code off_task}
 * @param score how sure the verifier was that the action is wrong, from 0 to 1
 * @param threshold the score at which it refuses
 */
public record ExecBlocked(
    String call, String intent, String reason, String rule, double score, double threshold) {

  static ExecBlocked parse(Object v) {
    if (!(v instanceof Map<?, ?>)) return null;
    Map<String, Object> b = Json.obj(v);
    return new ExecBlocked(
        Json.str(b.get("call"), ""),
        Json.str(b.get("intent")),
        Json.str(b.get("reason")),
        Json.str(b.get("rule")),
        Json.num(b.get("score")),
        Json.num(b.get("threshold")));
  }
}
