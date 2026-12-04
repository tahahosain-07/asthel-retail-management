import java.io.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.util.Base64;

class OracleJdbc {
    private static final BufferedReader input = new BufferedReader(
        new InputStreamReader(System.in, StandardCharsets.UTF_8));

    private static String decode(String value) {
        return new String(Base64.getDecoder().decode(value), StandardCharsets.UTF_8);
    }

    private static String encode(String value) {
        return Base64.getEncoder().encodeToString(value.getBytes(StandardCharsets.UTF_8));
    }

    private static void error(SQLException error) {
        System.out.println("ERROR " + error.getErrorCode() + " " + encode(error.getMessage()));
    }

    private static void bind(PreparedStatement statement, int index, String value) throws SQLException {
        switch (value.charAt(0)) {
            case '0' -> statement.setNull(index, Types.VARCHAR);
            case 'N' -> statement.setBigDecimal(index, new BigDecimal(value.substring(1)));
            case 'D' -> statement.setDate(index, Date.valueOf(value.substring(1)));
            case 'S' -> statement.setString(index, decode(value.substring(1)));
            default -> throw new IllegalArgumentException("Invalid bind type");
        }
    }

    private static String cell(ResultSet rows, int index, int type) throws SQLException {
        return switch (type) {
            case Types.NUMERIC, Types.DECIMAL, Types.INTEGER, Types.BIGINT, Types.DOUBLE, Types.FLOAT -> {
                BigDecimal number = rows.getBigDecimal(index);
                yield number == null ? "0" : "N" + number.toPlainString();
            }
            case Types.DATE, Types.TIMESTAMP -> {
                Timestamp time = rows.getTimestamp(index);
                yield time == null ? "0" : "D" + time.toLocalDateTime();
            }
            default -> {
                String value = rows.getString(index);
                yield value == null ? "0" : "S" + encode(value);
            }
        };
    }

    private static void execute(Connection connection, String[] fields) throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement(decode(fields[1]))) {
            statement.setQueryTimeout(10);
            boolean limited = fields[0].equals("QUERY");
            if (limited) {
                statement.setMaxRows(Integer.parseInt(fields[2]));
            } else {
                for (int i = 2; i < fields.length; i++) {
                    bind(statement, i - 1, fields[i]);
                }
            }
            if (!statement.execute()) {
                System.out.println("UPDATE " + statement.getUpdateCount());
                return;
            }
            try (ResultSet rows = statement.getResultSet()) {
                ResultSetMetaData metadata = rows.getMetaData();
                int count = metadata.getColumnCount();
                if (limited && count > 100) {
                    throw new SQLException("Select at most 100 result columns.");
                }
                String[] line = new String[count];
                int[] types = new int[count];
                for (int i = 0; i < count; i++) {
                    line[i] = encode(metadata.getColumnLabel(i + 1));
                    types[i] = metadata.getColumnType(i + 1);
                }
                System.out.println("COLUMNS " + String.join(" ", line));
                int outputSize = 0;
                while (rows.next()) {
                    for (int i = 0; i < count; i++) {
                        line[i] = cell(rows, i + 1, types[i]);
                    }
                    String output = String.join(" ", line);
                    if (limited && (outputSize += output.length()) > 4_000_000) {
                        throw new SQLException("Query result is too large. Select fewer columns or filter the rows.");
                    }
                    System.out.println("ROW " + output);
                }
                System.out.println("END");
            }
        }
    }

    public static void main(String[] args) throws Exception {
        Class.forName("oracle.jdbc.OracleDriver");
        DriverManager.setLoginTimeout(5);
        String dsn = decode(input.readLine());
        String user = decode(input.readLine());
        String password = decode(input.readLine());
        try (Connection connection = DriverManager.getConnection("jdbc:oracle:thin:@//" + dsn, user, password)) {
            connection.setAutoCommit(false);
            System.out.println("READY " + encode(connection.getMetaData().getDatabaseProductVersion())
                + " " + encode(connection.getMetaData().getDriverVersion()));
            try {
                String line;
                while ((line = input.readLine()) != null && !line.equals("CLOSE")) {
                    try {
                        String[] fields = line.split(" ", -1);
                        switch (fields[0]) {
                            case "EXEC", "QUERY" -> execute(connection, fields);
                            case "COMMIT" -> { connection.commit(); System.out.println("OK"); }
                            case "ROLLBACK" -> { connection.rollback(); System.out.println("OK"); }
                            default -> throw new IllegalArgumentException("Invalid JDBC command");
                        }
                    } catch (SQLException error) {
                        error(error);
                    }
                }
            } finally {
                connection.rollback();
            }
        } catch (SQLException error) {
            error(error);
        }
    }
}
