package ch.nokillswit

import ch.nokillswit.authz.ProblemItem
import ch.nokillswit.teamkpis.MAX_BATCH_CHANGES
import ch.nokillswit.teamkpis.MAX_BATCH_KPIS
import ch.nokillswit.teamkpis.TeamKpiType
import ch.nokillswit.teamkpis.TeamKpiValueBatchEntry
import ch.nokillswit.teamkpis.TeamKpiValueBatchRequest
import ch.nokillswit.teamkpis.TeamKpiValueResponse
import ch.nokillswit.teamkpis.TeamKpiValueWrite
import ch.nokillswit.teamkpis.planTeamKpiValueBatch
import ch.nokillswit.teamkpis.teamKpiBatchItemProblems
import ch.nokillswit.teamkpis.validateTeamKpiValueBatchShape
import io.ktor.server.plugins.BadRequestException
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

/** Pure tests of the batch value save: the shape validator, the item validator and the planner. */
class TeamKpiValueBatchPlanTest {
    private val today = LocalDate.of(2026, 11, 30)

    private fun set(date: String?, value: Double?) = TeamKpiValueWrite(date = date, value = value)

    private fun entry(
        kpiId: UInt = 1u,
        set: List<TeamKpiValueWrite> = emptyList(),
        remove: List<String> = emptyList(),
    ) = TeamKpiValueBatchEntry(kpiId, set, remove)

    private fun shape(vararg entries: TeamKpiValueBatchEntry) =
        validateTeamKpiValueBatchShape(TeamKpiValueBatchRequest(entries.toList()))

    // ---- shape ----

    @Test
    fun `a well-formed shape passes, at the limits too`() {
        shape(entry(set = listOf(set("2026-11-01", 1.0))))
        shape(*(1..MAX_BATCH_KPIS).map { entry(kpiId = it.toUInt(), remove = listOf("2026-11-01")) }.toTypedArray())
        val changes = (0 until MAX_BATCH_CHANGES).map { set("2026-01-01", it.toDouble()) }
        shape(entry(set = changes))
    }

    @Test
    fun `an empty list, too many KPIs, a repeated KPI, an entry without changes and too many changes are 400s`() {
        assertFailsWith<BadRequestException> { shape() }
        assertFailsWith<BadRequestException> {
            shape(*(1..MAX_BATCH_KPIS + 1).map { entry(kpiId = it.toUInt(), remove = listOf("2026-11-01")) }.toTypedArray())
        }
        assertFailsWith<BadRequestException> {
            shape(entry(kpiId = 4u, remove = listOf("2026-11-01")), entry(kpiId = 4u, remove = listOf("2026-11-02")))
        }
        assertFailsWith<BadRequestException> { shape(entry()) }
        assertFailsWith<BadRequestException> {
            shape(entry(set = (0..MAX_BATCH_CHANGES).map { set("2026-01-01", it.toDouble()) }))
        }
    }

    // ---- items ----

    private fun problems(e: TeamKpiValueBatchEntry, type: TeamKpiType = TeamKpiType.PERCENTAGE, index: Int = 2) =
        teamKpiBatchItemProblems(index, e, type, today)

    @Test
    fun `every item problem is reported at its own pointer in one pass`() {
        val found = problems(
            entry(
                set = listOf(
                    set("2026-11-01", 101.0), // 0: out of range
                    set("2026-11-02", null), // 1: no value
                    set(null, 5.0), // 2: no date
                    set("2026-13-40", 5.0), // 3: bad date
                    set("2026-12-24", 5.0), // 4: future
                    set("2026-11-03", 5.0), // 5: fine
                    set("2026-11-03", 6.0), // 6: duplicate of 5
                    set("2026-11-03", 101.0), // 7: duplicate of 5 AND out of range — both are reported
                ),
                remove = listOf("2026-11-03", "nope", "2026-11-09"),
            ),
        )
        assertEquals(
            listOf(
                "PERCENTAGE_OUT_OF_RANGE" to "#/kpis/2/set/0",
                "VALUE_REQUIRED" to "#/kpis/2/set/1",
                "DATE_REQUIRED" to "#/kpis/2/set/2",
                "DATE_INVALID" to "#/kpis/2/set/3",
                "DATE_IN_FUTURE" to "#/kpis/2/set/4",
                "DUPLICATE_DATE" to "#/kpis/2/set/6",
                "PERCENTAGE_OUT_OF_RANGE" to "#/kpis/2/set/7",
                "DUPLICATE_DATE" to "#/kpis/2/set/7",
                "DUPLICATE_DATE" to "#/kpis/2/remove/0",
                "DATE_INVALID" to "#/kpis/2/remove/1",
            ),
            found.map { it.code to it.pointer },
        )
    }

    @Test
    fun `an item carries the single routes' message, a clean entry has no problems, a NUMBER KPI takes any finite value`() {
        val found = problems(entry(set = listOf(set("2026-11-01", 101.0))))
        assertEquals(
            listOf(ProblemItem("PERCENTAGE_OUT_OF_RANGE", "A PERCENTAGE value must be between 0 and 100", "#/kpis/2/set/0")),
            found,
        )
        assertEquals(emptyList(), problems(entry(set = listOf(set("2026-11-01", 100.0)), remove = listOf("2026-11-02"))))
        assertEquals(emptyList(), problems(entry(set = listOf(set("2026-11-01", 1_000_000.0))), TeamKpiType.NUMBER))
    }

    // ---- planner ----

    private fun point(id: UInt, date: String, value: Double) = TeamKpiValueResponse(id, date, value)

    @Test
    fun `the planner splits recorded, corrected and removed and drops the no-ops, dates ascending`() {
        val existing = listOf(point(1u, "2026-11-02", 10.0), point(2u, "2026-11-04", 20.0), point(3u, "2026-11-06", 30.0))
            .associateBy { it.date }
        val plan = planTeamKpiValueBatch(
            entry(
                kpiId = 9u,
                set = listOf(
                    set("2026-11-09", 3.0), // new
                    set("2026-11-02", 11.0), // corrected
                    set("2026-11-04", 20.0), // same value: no-op
                    set("2026-11-01", 4.0), // new, earlier — sorts first
                ),
                remove = listOf("2026-11-06", "2026-11-07"), // present / absent (no-op)
            ),
            existing,
        )
        assertEquals(9u, plan.kpiId)
        assertEquals(listOf("2026-11-01" to 4.0, "2026-11-09" to 3.0), plan.recorded)
        assertEquals(listOf(1u to 11.0), plan.corrected.map { it.old.id to it.newValue })
        assertEquals(listOf(3u), plan.removed.map { it.id })
        assertEquals(4, plan.changeCount)
    }

    @Test
    fun `a replay plans nothing`() {
        val existing = listOf(point(1u, "2026-11-02", 10.0)).associateBy { it.date }
        val plan = planTeamKpiValueBatch(
            entry(set = listOf(set("2026-11-02", 10.0)), remove = listOf("2026-11-20")),
            existing,
        )
        assertEquals(0, plan.changeCount)
    }
}
