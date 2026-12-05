FROM ghcr.io/graalvm/native-image-community:25 AS builder
RUN microdnf install -y maven findutils
WORKDIR /build/backend
COPY backend/pom.xml .
RUN mvn dependency:go-offline -q
COPY backend/src ./src
COPY skills /build/skills
ENV SPRING_PROFILES_ACTIVE=prod
RUN mvn -Pnative native:compile -DskipTests -q

FROM debian:12-slim
WORKDIR /app
COPY --from=builder /build/backend/target/training-planner-backend ./app
EXPOSE 8080
ENV SPRING_PROFILES_ACTIVE=prod
# Heap sized for cold starts: with the native image defaults (young generation = 10% of the max
# heap, ~40 MB at 512 MiB) startup runs ~6 GC pauses, ~300 ms in total. A 300 MB initial heap with
# a 200 MB young generation takes one (~90 ms). Resident memory is ~410 MB after the first
# requests: needs the Cloud Run default of 512 MiB or more; lower both if the limit goes down.
ENTRYPOINT ["./app", "-Xms300m", "-Xmn200m"]
