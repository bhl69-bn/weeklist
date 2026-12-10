package app.weeklist.todo;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * The small amount of task logic the widget needs, kept free of Android types so
 * it can be unit-tested on the JVM.
 *
 * "Due" means unfinished and scheduled for today or an earlier day - the same
 * rule the in-app reminder uses. Anything completed is left out of the list but
 * counted for today's progress.
 */
public final class WidgetTasks {

    public static final class Task {
        public final String title;
        public final boolean done;
        public final String date;
        public final String origin;

        public Task(String title, boolean done, String date) {
            this(title, done, date, "");
        }

        public Task(String title, boolean done, String date, String origin) {
            this.title = title;
            this.done = done;
            this.date = date;
            this.origin = origin == null ? "" : origin;
        }
    }

    private WidgetTasks() {}

    // Strict, so "2026-99-99" is rejected instead of being normalised into a
    // different date by the default SMART resolver.
    private static final DateTimeFormatter DATE_PARSER =
            DateTimeFormatter.ofPattern("uuuu-MM-dd").withResolverStyle(ResolverStyle.STRICT);

    public static List<Task> dueToday(List<Task> tasks, LocalDate today) {
        String todayIso = today.toString();
        List<Task> due = new ArrayList<>();

        for (Task task : tasks) {
            if (task.done || task.date.compareTo(todayIso) > 0) continue;
            due.add(task);
        }

        due.sort((left, right) -> {
            int byDate = left.date.compareTo(right.date);
            return byDate != 0
                    ? byDate
                    : String.CASE_INSENSITIVE_ORDER.compare(left.title, right.title);
        });

        return due;
    }

    public static int doneToday(List<Task> tasks, LocalDate today) {
        String todayIso = today.toString();
        int done = 0;

        for (Task task : tasks) {
            if (task.done && task.date.equals(todayIso)) done += 1;
        }

        return done;
    }

    /** "○  Pay bills  ·  from Dec 9", or just the title for today's tasks. */
    public static String rowLabel(Task task, LocalDate today) {
        StringBuilder label = new StringBuilder("\u25CB  ").append(task.title);

        // A rolled-over task keeps its first day in `origin` while its date moves
        // to today, so prefer the origin when deciding whether to show "from".
        String source = task.origin.isEmpty() ? task.date : task.origin;

        if (!source.equals(today.toString())) {
            try {
                // Parse first: appending "from" before a failed parse would
                // leave a dangling label.
                String started = LocalDate.parse(source, DATE_PARSER)
                        .format(DateTimeFormatter.ofPattern(
                                "MMM d", Locale.getDefault()));
                label.append("  \u00B7  from ").append(started);
            } catch (DateTimeParseException ignored) {
                // A malformed date just loses the "from" label.
            }
        }

        return label.toString();
    }
}
