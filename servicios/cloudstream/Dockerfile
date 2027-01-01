FROM gradle:9.4.1-jdk21@sha256:2d34fc215310891039e1b2b7797632de8d59eab54496c134bc2da711ba651c50 AS compilar
WORKDIR /src
COPY . .
RUN gradle --no-daemon installDist avisos

FROM eclipse-temurin:21-jre-alpine@sha256:5d7689f47d670aca766b9503a70bccc2d73b4eb9221ae8f714ae958313c4ce70
RUN apk add --no-cache curl && mkdir /datos /canal && chown 10001:10001 /datos /canal
COPY --from=compilar /src/build/install/cloudstream/lib/ /opt/cloudstream/
# Licencias de las bibliotecas, del sistema y de Java (/opt/java/openjdk/legal)
COPY --from=compilar /src/build/avisos/ /avisos/
COPY LICENSE licencias/ /avisos/licencias/
RUN awk -F: 'BEGIN{OFS="\t"} /^P:/{p=$2} /^V:/{v=$2} /^L:/{l=$2} /^o:/{o=$2} /^c:/{c=$2} /^$/{print p,v,l,"https://github.com/alpinelinux/aports/tree/" c "/main/" o}' /lib/apk/db/installed > /avisos/alpine.tsv \
  && cp /opt/java/openjdk/release /avisos/java.txt
USER 10001:10001
ENTRYPOINT ["java","-XX:TieredStopAtLevel=1","-XX:ActiveProcessorCount=2","-Xmx180m","-cp","/opt/cloudstream/*","nexus.ServicioKt"]
