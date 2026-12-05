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
# Start with a 256 MB heap: from the native image's default tiny heap, startup triggers ~8 GC pauses
# (4 of them full, ~400 ms in total); with -Xms256m it is ~5 pauses / ~260 ms. Needs the
# Cloud Run default of 512 MiB or more; lower it if the memory limit goes down.
ENTRYPOINT ["./app", "-Xms256m"]
