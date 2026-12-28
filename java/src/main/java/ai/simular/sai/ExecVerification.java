package ai.simular.sai;

import java.util.Map;

/**
 * What the step verifier did in a block sent with {@code verify}. Scrolls and pointer moves are not
 * checked.
 *
 * @param checked actions the verifier checked and let run
 * @param skipped actions the code ran with {@code verify: false}
 * @param unchecked actions that ran without a check because the check could not be made (e.g. no
 *     credits left)
 * @param uncheckedReason why, for the first unchecked action
 */
public record ExecVerification(int checked, int skipped, int unchecked, String uncheckedReason) {

  static ExecVerification parse(Object v) {
    if (!(v instanceof Map<?, ?>)) return null;
    Map<String, Object> d = Json.obj(v);
    return new ExecVerification(
        Json.integer(d.get("checked")),
        Json.integer(d.get("skipped")),
        Json.integer(d.get("unchecked")),
        Json.str(d.get("uncheckedReason")));
  }
}
