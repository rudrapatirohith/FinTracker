# Build the Spring Boot API with Java 21 and Maven.
# The Docker build context is the repository root.
FROM maven:3.9.9-eclipse-temurin-21 AS build

WORKDIR /workspace

# Copy the Maven descriptor first to make dependency layers cacheable.
COPY services/core-api/pom.xml services/core-api/pom.xml

# Resolve dependencies before copying source code.
RUN mvn --batch-mode --no-transfer-progress \
    -f services/core-api/pom.xml \
    dependency:go-offline

# Copy the backend source and package the executable Spring Boot JAR.
COPY services/core-api/src services/core-api/src

RUN mvn --batch-mode --no-transfer-progress \
    -f services/core-api/pom.xml \
    -DskipTests \
    package


# Run the packaged application on a minimal Java 21 runtime.
FROM eclipse-temurin:21-jre AS runtime

WORKDIR /app

# Run as a non-root user inside the container.
RUN useradd --system --uid 10001 --create-home --shell /usr/sbin/nologin spring
USER 10001:10001

# Keep the JVM within the container memory limit and fail fast on OOM.
ENV JAVA_TOOL_OPTIONS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=70.0 -XX:+ExitOnOutOfMemoryError"

COPY --from=build --chown=10001:10001 \
    /workspace/services/core-api/target/core-api-0.0.1-SNAPSHOT.jar \
    /app/app.jar

# Render supplies PORT at runtime. Fall back to 10000 for local container runs.
EXPOSE 10000

ENTRYPOINT ["sh", "-c", "exec java -jar /app/app.jar --server.port=${PORT:-10000}"]
