package expo.modules.t3localnotifications

import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AlertPolicyTest {
  private val now = Instant.parse("2026-12-15T12:00:00Z").toEpochMilli()
  private val seen = mutableSetOf<String>()
  private val policy = AlertPolicy { now }

  private fun state(phase: String?, at: String = "2026-12-15T11:59:00Z") =
    AgentState("env", "mcp:thread", phase, "Fix it", "Repo", at, "/threads/env/mcp%3Athread")

  private fun decide(state: AgentState, onScreen: String? = null) =
    policy.decide(state, onScreen) { seen.add(it) }

  @Test
  fun alertsOnceForAWaitAndCancelsItWhenAnsweredElsewhere() {
    assertTrue(decide(state("waiting_for_approval")) is AlertAction.Post)
    assertEquals(AlertAction.None, decide(state("waiting_for_approval")))
    assertEquals(AlertAction.Cancel("env|mcp:thread"), decide(state("running")))
    assertEquals(1, policy.workingCount)
  }

  @Test
  fun skipsStaleCompletionsAndTheThreadOnScreen() {
    assertEquals(AlertAction.None, decide(state("completed", "2026-12-15T10:00:00Z")))
    assertEquals(AlertAction.None, decide(state("failed"), onScreen = "/threads/env/mcp:thread"))
    assertTrue(decide(state("completed")) is AlertAction.Post)
  }

  @Test
  fun clearsAWaitThatFinishesOnScreen() {
    assertTrue(decide(state("waiting_for_input")) is AlertAction.Post)
    assertEquals(
      AlertAction.Cancel("env|mcp:thread"),
      decide(state("completed"), onScreen = "/threads/env/mcp:thread")
    )
  }
}
