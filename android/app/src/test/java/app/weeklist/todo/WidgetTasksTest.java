package app.weeklist.todo;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;

public class WidgetTasksTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 11);

    @Test
    public void dueTodayKeepsUnfinishedTasksUpToToday() {
        List<WidgetTasks.Task> due = WidgetTasks.dueToday(
                Arrays.asList(
                        new WidgetTasks.Task("Yesterday", false, "2026-12-10"),
                        new WidgetTasks.Task("Today", false, "2026-12-11"),
                        new WidgetTasks.Task("Tomorrow", false, "2026-12-12"),
                        new WidgetTasks.Task("Done earlier", true, "2026-12-09"),
                        new WidgetTasks.Task("Done today", true, "2026-12-11")),
                TODAY);

        assertEquals(2, due.size());
        assertEquals("Yesterday", due.get(0).title);
        assertEquals("Today", due.get(1).title);
    }

    @Test
    public void equalDaysSortAlphabetically() {
        List<WidgetTasks.Task> due = WidgetTasks.dueToday(
                Arrays.asList(
                        new WidgetTasks.Task("walk", false, "2026-12-11"),
                        new WidgetTasks.Task("Call", false, "2026-12-11")),
                TODAY);

        assertEquals("Call", due.get(0).title);
        assertEquals("walk", due.get(1).title);
    }

    @Test
    public void doneTodayCountsOnlyTodaysFinishedTasks() {
        List<WidgetTasks.Task> tasks = Arrays.asList(
                new WidgetTasks.Task("Old", true, "2026-12-10"),
                new WidgetTasks.Task("Today", true, "2026-12-11"),
                new WidgetTasks.Task("Later", true, "2026-12-12"),
                new WidgetTasks.Task("Open", false, "2026-12-11"));

        assertEquals(1, WidgetTasks.doneToday(tasks, TODAY));
        assertEquals(0, WidgetTasks.doneToday(tasks, LocalDate.of(2026, 12, 13)));
    }

    @Test
    public void olderRowsCarryTheirStartDate() {
        String older = WidgetTasks.rowLabel(
                new WidgetTasks.Task("Pay bills", false, "2026-12-09"), TODAY);
        String today = WidgetTasks.rowLabel(
                new WidgetTasks.Task("Read", false, "2026-12-11"), TODAY);

        assertTrue(older.contains("Pay bills"));
        assertTrue(older.contains("from"));
        assertEquals("\u25CB  Read", today);
    }

    @Test
    public void rolledOverRowsUseTheirOriginDate() {
        String label = WidgetTasks.rowLabel(
                new WidgetTasks.Task("Carried", false, "2026-12-11", "2026-12-05"),
                TODAY);

        assertTrue(label.contains("Carried"));
        assertTrue(label.contains("from"));
        assertFalse(label.contains("from Dec 11"));
    }

    @Test
    public void originEqualToTodayAddsNoLabel() {
        String label = WidgetTasks.rowLabel(
                new WidgetTasks.Task("Fresh", false, "2026-12-11", "2026-12-11"),
                TODAY);

        assertEquals("\u25CB  Fresh", label);
    }

    @Test
    public void malformedDatesFallBackToTheTitle() {
        String label = WidgetTasks.rowLabel(
                new WidgetTasks.Task("Weird", false, "2026-99-99"), TODAY);

        assertEquals("\u25CB  Weird", label);
    }

    @Test
    public void clearDaysProduceNoRows() {
        List<WidgetTasks.Task> due = WidgetTasks.dueToday(
                Arrays.asList(
                        new WidgetTasks.Task("Done", true, "2026-12-11"),
                        new WidgetTasks.Task("Future", false, "2026-12-20")),
                TODAY);

        assertTrue(due.isEmpty());
        assertFalse(WidgetTasks.doneToday(due, TODAY) > 0);
    }
}
